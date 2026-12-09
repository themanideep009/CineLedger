const express = require('express');
const router = express.Router();
const QRCode = require('qrcode');
const Show = require('../models/Show');
const Booking = require('../models/Booking');
const Ticket = require('../models/Ticket');
const Movie = require('../models/Movie');
const Theatre = require('../models/Theatre');
const PaymentTransaction = require('../models/PaymentTransaction');
const { verifyToken, requireRole } = require('../middleware/auth');
const { logAuditEvent } = require('../middleware/audit');
const { dispatchTicketNotifications } = require('../services/notificationService');
const {
  PROMO_CATALOG,
  generateGatewayId,
  calculateOrderPricing,
  generatePaymentSignature,
  verifyPaymentSignature,
  generateTicketHmac,
  authorizePaymentInstrument,
} = require('../services/paymentGatewayService');

// GET /api/payments/promos (Public list of active promo offers)
router.get('/promos', (req, res) => {
  res.json(Object.values(PROMO_CATALOG));
});

// POST /api/payments/validate-promo (Preview discount & fee breakdown)
router.post('/validate-promo', verifyToken, async (req, res) => {
  try {
    const { showId, seatIds, promoCode } = req.body;
    if (!showId || !Array.isArray(seatIds) || seatIds.length === 0) {
      return res.status(400).json({ message: 'showId and seatIds are required.' });
    }

    const show = await Show.findById(showId);
    if (!show) {
      return res.status(404).json({ message: 'Show not found.' });
    }

    const pricing = calculateOrderPricing({
      seatPrice: show.price,
      seatIds,
      promoCode,
      source: 'online',
    });

    if (pricing.error) {
      return res.status(400).json({ message: pricing.error });
    }

    res.json({
      valid: true,
      pricing,
    });
  } catch (error) {
    res.status(500).json({ message: 'Error validating promo code.', error: error.message });
  }
});

// POST /api/payments/create-order (Step 1 of CinePay Gateway Checkout)
router.post('/create-order', verifyToken, async (req, res) => {
  try {
    const { showId, seatIds, promoCode = '', customerName, customerEmail, customerPhone } = req.body;

    if (!showId || !Array.isArray(seatIds) || seatIds.length === 0) {
      return res.status(400).json({ message: 'showId and a non-empty seatIds array are required.' });
    }

    if (seatIds.length > 10) {
      return res.status(400).json({ message: 'Maximum 10 seats allowed per transaction.' });
    }

    const show = await Show.findById(showId).populate('movieId theatreId screenId');
    if (!show) {
      return res.status(404).json({ message: 'Show not found.' });
    }

    if (show.status !== 'SCHEDULED') {
      return res.status(400).json({ message: 'Show is not active for booking.' });
    }

    // Check if any selected seat is already booked
    const conflictingSeats = seatIds.filter((s) => show.bookedSeats.includes(s));
    if (conflictingSeats.length > 0) {
      return res.status(409).json({
        message: `Seat(s) ${conflictingSeats.join(', ')} are already reserved. Please select different seats.`,
        conflict: true,
        conflictingSeats,
      });
    }

    const pricing = calculateOrderPricing({
      seatPrice: show.price,
      seatIds,
      promoCode,
      source: 'online',
    });

    if (pricing.error) {
      return res.status(400).json({ message: pricing.error });
    }

    const orderId = generateGatewayId('order_CL');

    const transaction = new PaymentTransaction({
      orderId,
      userId: req.user._id,
      showId: show._id,
      seatIds,
      baseAmount: pricing.baseAmount,
      convenienceFee: pricing.convenienceFee,
      gstAmount: pricing.gstAmount,
      discountAmount: pricing.discountAmount,
      promoCode: pricing.appliedPromo,
      finalAmount: pricing.finalAmount,
      currency: 'INR',
      status: 'CREATED',
      customerName: customerName || req.user.name,
      customerEmail: customerEmail || req.user.email || '',
      customerPhone: customerPhone || req.user.phone || '',
      events: [
        {
          status: 'CREATED',
          message: `CinePay order initialized for ${seatIds.length} seat(s) (${seatIds.join(', ')})`,
        },
      ],
    });

    await transaction.save();

    await logAuditEvent({
      actor: req.user,
      action: 'PAYMENT_ORDER_CREATED',
      entityType: 'PaymentTransaction',
      entityId: transaction._id,
      details: {
        orderId,
        showId,
        seatIds,
        finalAmount: pricing.finalAmount,
        promoCode: pricing.appliedPromo || null,
      },
    });

    res.status(201).json({
      orderId,
      transactionId: transaction._id,
      currency: 'INR',
      pricing,
      showSummary: {
        movieTitle: show.movieId?.title,
        theatreName: show.theatreId?.name,
        city: show.theatreId?.city,
        screenName: show.screenId?.name,
        showTime: show.showTime,
      },
      availablePromos: Object.values(PROMO_CATALOG),
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create payment order.', error: error.message });
  }
});

// POST /api/payments/verify-and-capture (Step 2: Authorize Instrument, Verify HMAC, Lock Seats, Issue Booking & QR Ticket)
router.post('/verify-and-capture', verifyToken, async (req, res) => {
  try {
    const { orderId, method = 'UPI', paymentDetails = {}, promoCode, customerName, customerEmail, customerPhone } = req.body;

    if (!orderId) {
      return res.status(400).json({ message: 'orderId is required.' });
    }

    const transaction = await PaymentTransaction.findOne({ orderId });
    if (!transaction) {
      return res.status(404).json({ message: 'Payment order not found.' });
    }

    if (transaction.userId.toString() !== req.user._id.toString() && req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ message: 'Unauthorized to capture this payment order.' });
    }

    if (transaction.status === 'CAPTURED') {
      return res.status(409).json({ message: 'This payment order has already been captured.' });
    }

    if (transaction.status === 'REFUNDED') {
      return res.status(400).json({ message: 'This payment order has already been refunded.' });
    }

    const show = await Show.findById(transaction.showId).populate('movieId theatreId screenId');
    if (!show) {
      return res.status(404).json({ message: 'Associated show not found.' });
    }

    // Recompute pricing if promoCode updated right before capture
    if (promoCode !== undefined && promoCode !== transaction.promoCode) {
      const updatedPricing = calculateOrderPricing({
        seatPrice: show.price,
        seatIds: transaction.seatIds,
        promoCode,
        source: 'online',
      });
      if (updatedPricing.error) {
        return res.status(400).json({ message: updatedPricing.error });
      }
      transaction.baseAmount = updatedPricing.baseAmount;
      transaction.convenienceFee = updatedPricing.convenienceFee;
      transaction.gstAmount = updatedPricing.gstAmount;
      transaction.discountAmount = updatedPricing.discountAmount;
      transaction.promoCode = updatedPricing.appliedPromo;
      transaction.finalAmount = updatedPricing.finalAmount;
    }

    // 1. Authorize Payment Instrument (UPI / Card / NetBanking / Wallet)
    const normalizedMethod = method.toUpperCase();
    const authResult = authorizePaymentInstrument({ method: normalizedMethod, paymentDetails });

    if (!authResult.authorized) {
      transaction.status = 'FAILED';
      transaction.method = normalizedMethod;
      transaction.failureReason = authResult.failureReason;
      transaction.events.push({
        status: 'FAILED',
        message: authResult.failureReason,
      });
      await transaction.save();

      await logAuditEvent({
        actor: req.user,
        action: 'PAYMENT_FAILED',
        entityType: 'PaymentTransaction',
        entityId: transaction._id,
        details: {
          orderId,
          method: normalizedMethod,
          reason: authResult.failureReason,
        },
      });

      return res.status(402).json({
        success: false,
        canRetry: true,
        orderId,
        message: authResult.failureReason,
        failureReason: authResult.failureReason,
      });
    }

    // 2. Generate Payment ID & Cryptographic HMAC Signature
    const paymentId = generateGatewayId('pay_CL');
    const signature = generatePaymentSignature({
      orderId: transaction.orderId,
      paymentId,
      finalAmount: transaction.finalAmount,
      currency: transaction.currency,
    });

    const isSigValid = verifyPaymentSignature({
      orderId: transaction.orderId,
      paymentId,
      finalAmount: transaction.finalAmount,
      currency: transaction.currency,
      signature,
    });

    if (!isSigValid) {
      return res.status(500).json({ message: 'Payment gateway HMAC signature verification failed.' });
    }

    // 3. Atomic Seat Lock (Race-Condition Safe)
    const updatedShow = await Show.findOneAndUpdate(
      {
        _id: transaction.showId,
        bookedSeats: { $nin: transaction.seatIds },
      },
      {
        $push: { bookedSeats: { $each: transaction.seatIds } },
      },
      { new: true }
    );

    if (!updatedShow) {
      // Auto-refund because seats were taken concurrently during checkout
      const refundId = generateGatewayId('rfnd_CL');
      transaction.paymentId = paymentId;
      transaction.method = normalizedMethod;
      transaction.methodDetails = authResult.methodDetails;
      transaction.hmacSignature = signature;
      transaction.status = 'REFUNDED';
      transaction.refundId = refundId;
      transaction.refundAmount = transaction.finalAmount;
      transaction.refundedAt = new Date();
      transaction.failureReason = 'Seats reserved by another buyer during payment; automatic instant refund issued.';
      transaction.events.push(
        { status: 'AUTHORIZED', message: `Authorized via ${normalizedMethod}` },
        { status: 'REFUNDED', message: `Seat conflict detected — auto-refund ${refundId} issued for ₹${transaction.finalAmount}` }
      );
      await transaction.save();

      await logAuditEvent({
        actor: req.user,
        action: 'PAYMENT_AUTO_REFUNDED',
        entityType: 'PaymentTransaction',
        entityId: transaction._id,
        details: { orderId, paymentId, refundId, seatIds: transaction.seatIds },
      });

      return res.status(409).json({
        conflict: true,
        autoRefunded: true,
        refundId,
        message: `Double-booking prevented: One or more seats (${transaction.seatIds.join(', ')}) were just booked by another user. Your payment of ₹${transaction.finalAmount} has been automatically refunded (${refundId}).`,
      });
    }

    // 4. Create Confirmed Booking
    const finalName = customerName || transaction.customerName || req.user.name;
    const finalEmail = customerEmail || transaction.customerEmail || req.user.email || '';
    const finalPhone = customerPhone || transaction.customerPhone || req.user.phone || '';

    const booking = new Booking({
      showId: transaction.showId,
      customerId: req.user._id,
      customerName: finalName,
      customerPhone: finalPhone,
      seatIds: transaction.seatIds,
      baseAmount: transaction.baseAmount,
      convenienceFee: transaction.convenienceFee,
      gstAmount: transaction.gstAmount,
      discountAmount: transaction.discountAmount,
      promoCode: transaction.promoCode,
      totalAmount: transaction.finalAmount,
      paymentMethod: normalizedMethod,
      paymentStatus: 'COMPLETED',
      paymentTransactionId: transaction._id,
      orderId: transaction.orderId,
      paymentId,
      source: 'online',
      status: 'CONFIRMED',
    });

    await booking.save();

    // 5. Generate Cryptographically Signed QR Ticket
    const ticketId = `CL-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const ticketHmac = generateTicketHmac({
      ticketId,
      bookingId: booking._id,
      showId: transaction.showId,
      seatIds: transaction.seatIds,
    });

    const qrPayload = JSON.stringify({
      ticketId,
      bookingId: booking._id,
      showId: transaction.showId,
      movieTitle: show.movieId?.title || 'Movie Ticket',
      seatIds: transaction.seatIds,
      hmac: ticketHmac.slice(0, 24),
      issuedAt: new Date().toISOString(),
    });

    const qrCodeDataUrl = await QRCode.toDataURL(qrPayload);

    const ticket = new Ticket({
      bookingId: booking._id,
      ticketId,
      qrPayload,
      hmacSignature: ticketHmac,
      status: 'ISSUED',
    });

    await ticket.save();

    // 6. Capture Payment Transaction
    transaction.paymentId = paymentId;
    transaction.bookingId = booking._id;
    transaction.method = normalizedMethod;
    transaction.methodDetails = authResult.methodDetails;
    transaction.hmacSignature = signature;
    transaction.status = 'CAPTURED';
    transaction.failureReason = '';
    transaction.customerName = finalName;
    transaction.customerEmail = finalEmail;
    transaction.customerPhone = finalPhone;
    transaction.events.push(
      { status: 'AUTHORIZED', message: `Payment authorized via ${normalizedMethod}` },
      { status: 'CAPTURED', message: `Captured ₹${transaction.finalAmount} (Payment ID: ${paymentId})` }
    );
    await transaction.save();

    // 7. Log Audit Events
    await logAuditEvent({
      actor: req.user,
      action: 'PAYMENT_CAPTURED',
      entityType: 'PaymentTransaction',
      entityId: transaction._id,
      details: {
        orderId: transaction.orderId,
        paymentId,
        method: normalizedMethod,
        finalAmount: transaction.finalAmount,
        promoCode: transaction.promoCode || null,
        ticketId,
      },
    });

    await logAuditEvent({
      actor: req.user,
      action: 'BOOKING_CREATED',
      entityType: 'Booking',
      entityId: booking._id,
      details: {
        ticketId,
        seats: transaction.seatIds,
        totalAmount: transaction.finalAmount,
        source: 'online',
        paymentId,
        showId: transaction.showId,
      },
    });

    // 8. Dispatch Notifications
    const notificationResults = await dispatchTicketNotifications({
      user: req.user,
      booking,
      ticket,
      show,
      customerEmail: finalEmail,
      customerPhone: finalPhone,
    });

    res.status(201).json({
      success: true,
      message: 'Payment captured and ticket confirmed! Email & WhatsApp QR pass dispatched.',
      booking,
      ticket: {
        id: ticket._id,
        ticketId: ticket.ticketId,
        status: ticket.status,
        hmacSignature: ticket.hmacSignature,
        qrCodeDataUrl,
      },
      transaction: {
        id: transaction._id,
        orderId: transaction.orderId,
        paymentId: transaction.paymentId,
        status: transaction.status,
        method: transaction.method,
        methodDetails: transaction.methodDetails,
        finalAmount: transaction.finalAmount,
        hmacSignature: transaction.hmacSignature,
      },
      notifications: notificationResults,
    });
  } catch (error) {
    res.status(500).json({ message: 'Error capturing payment.', error: error.message });
  }
});

// POST /api/payments/refund/:bookingId (Cancel Booking & Process Instant Gateway Refund)
router.post('/refund/:bookingId', verifyToken, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.bookingId).populate({
      path: 'showId',
      populate: [{ path: 'movieId' }, { path: 'theatreId' }],
    });

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found.' });
    }

    const isOwner = booking.customerId && booking.customerId.toString() === req.user._id.toString();
    const isAdmin = ['THEATRE_ADMIN', 'SUPER_ADMIN'].includes(req.user.role);

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: 'Forbidden. You cannot cancel or refund this booking.' });
    }

    if (booking.status === 'CANCELLED') {
      return res.status(400).json({ message: 'Booking is already cancelled and refunded.' });
    }

    const ticket = await Ticket.findOne({ bookingId: booking._id });
    if (ticket && ticket.status === 'USED') {
      return res.status(400).json({
        message: 'Cannot cancel or refund: Ticket has already been scanned and used at the theatre gate.',
      });
    }

    // Refund Policy Calculation (100% for admin override, 90% if >= 2 hours before showtime, 50% otherwise)
    const showTimeMs = booking.showId?.showTime ? new Date(booking.showId.showTime).getTime() : Date.now() + 86400000;
    const hoursUntilShow = (showTimeMs - Date.now()) / (1000 * 60 * 60);

    let refundPercentage = 90;
    if (isAdmin && req.body?.fullRefund) {
      refundPercentage = 100;
    } else if (hoursUntilShow < 2) {
      refundPercentage = 50;
    }

    const refundAmount = Math.round((booking.totalAmount * refundPercentage) / 100);
    const refundId = generateGatewayId('rfnd_CL');

    // Release seats from Show
    if (booking.showId?._id && booking.seatIds?.length > 0) {
      await Show.findByIdAndUpdate(booking.showId._id, {
        $pull: { bookedSeats: { $in: booking.seatIds } },
      });
    }

    // Revoke Ticket
    if (ticket) {
      ticket.status = 'CANCELLED';
      await ticket.save();
    }

    // Update Booking
    booking.status = 'CANCELLED';
    booking.paymentStatus = 'REFUNDED';
    booking.refundAmount = refundAmount;
    booking.cancelledAt = new Date();
    await booking.save();

    // Update PaymentTransaction if linked
    let transaction = null;
    if (booking.paymentTransactionId) {
      transaction = await PaymentTransaction.findById(booking.paymentTransactionId);
    } else if (booking.orderId) {
      transaction = await PaymentTransaction.findOne({ orderId: booking.orderId });
    }

    if (transaction) {
      transaction.status = 'REFUNDED';
      transaction.refundId = refundId;
      transaction.refundAmount = refundAmount;
      transaction.refundedAt = new Date();
      transaction.events.push({
        status: 'REFUNDED',
        message: `${refundPercentage}% instant refund (₹${refundAmount}) processed (${refundId})`,
      });
      await transaction.save();
    }

    await logAuditEvent({
      actor: req.user,
      action: 'BOOKING_CANCELLED_REFUNDED',
      entityType: 'Booking',
      entityId: booking._id,
      details: {
        refundId,
        refundAmount,
        refundPercentage,
        releasedSeats: booking.seatIds,
        ticketId: ticket?.ticketId || null,
      },
    });

    res.json({
      success: true,
      message: `Booking cancelled! ₹${refundAmount} (${refundPercentage}%) instant refund initiated (${refundId}).`,
      refundId,
      refundAmount,
      refundPercentage,
      booking,
    });
  } catch (error) {
    res.status(500).json({ message: 'Error processing refund.', error: error.message });
  }
});

// GET /api/payments/my-transactions (Customer payment history)
router.get('/my-transactions', verifyToken, async (req, res) => {
  try {
    const transactions = await PaymentTransaction.find({ userId: req.user._id })
      .populate({
        path: 'showId',
        populate: [{ path: 'movieId', select: 'title posterUrl' }, { path: 'theatreId', select: 'name city' }],
      })
      .populate('bookingId', 'status seatIds totalAmount')
      .sort({ createdAt: -1 });

    res.json(transactions);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching payment transactions.', error: error.message });
  }
});

// GET /api/payments/ledger (Gateway settlement ledger for Admin / Producer / Theatre Admin)
router.get('/ledger', verifyToken, requireRole(['THEATRE_ADMIN', 'PRODUCER', 'SUPER_ADMIN']), async (req, res) => {
  try {
    const filter = {};

    if (req.user.role === 'PRODUCER') {
      const ownedMovies = await Movie.find({ producerId: req.user._id }).select('_id');
      const movieIds = ownedMovies.map((m) => m._id);
      const shows = await Show.find({ movieId: { $in: movieIds } }).select('_id');
      filter.showId = { $in: shows.map((s) => s._id) };
    } else if (req.user.role === 'THEATRE_ADMIN') {
      const theatre = await Theatre.findOne({ adminId: req.user._id });
      if (theatre) {
        const shows = await Show.find({ theatreId: theatre._id }).select('_id');
        filter.showId = { $in: shows.map((s) => s._id) };
      }
    }

    const transactions = await PaymentTransaction.find(filter)
      .populate({
        path: 'showId',
        populate: [
          { path: 'movieId', select: 'title' },
          { path: 'theatreId', select: 'name city' },
        ],
      })
      .populate('userId', 'name email role')
      .sort({ createdAt: -1 })
      .limit(150);

    let capturedTotal = 0;
    let refundedTotal = 0;
    let totalConvenienceFee = 0;
    let totalGst = 0;
    let totalDiscounts = 0;
    let capturedCount = 0;
    let failedCount = 0;
    let refundedCount = 0;

    transactions.forEach((tx) => {
      if (tx.status === 'CAPTURED') {
        capturedTotal += tx.finalAmount;
        totalConvenienceFee += tx.convenienceFee || 0;
        totalGst += tx.gstAmount || 0;
        totalDiscounts += tx.discountAmount || 0;
        capturedCount++;
      } else if (tx.status === 'REFUNDED') {
        refundedTotal += tx.refundAmount || tx.finalAmount;
        refundedCount++;
      } else if (tx.status === 'FAILED') {
        failedCount++;
      }
    });

    res.json({
      summary: {
        totalTransactions: transactions.length,
        capturedTotal,
        refundedTotal,
        netSettled: Math.max(0, capturedTotal - refundedTotal),
        totalConvenienceFee,
        totalGst,
        totalDiscounts,
        capturedCount,
        failedCount,
        refundedCount,
      },
      transactions,
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching payment gateway ledger.', error: error.message });
  }
});

// GET /api/payments/receipt/:id (Fetch single transaction receipt)
router.get('/receipt/:id', verifyToken, async (req, res) => {
  try {
    const idParam = req.params.id;
    let tx = null;
    if (idParam.startsWith('order_')) {
      tx = await PaymentTransaction.findOne({ orderId: idParam });
    } else if (idParam.startsWith('pay_')) {
      tx = await PaymentTransaction.findOne({ paymentId: idParam });
    } else {
      tx = await PaymentTransaction.findById(idParam);
    }

    if (!tx) {
      return res.status(404).json({ message: 'Payment receipt not found.' });
    }

    if (
      tx.userId.toString() !== req.user._id.toString() &&
      !['SUPER_ADMIN', 'THEATRE_ADMIN', 'PRODUCER'].includes(req.user.role)
    ) {
      return res.status(403).json({ message: 'Forbidden to view this receipt.' });
    }

    await tx.populate([
      {
        path: 'showId',
        populate: [{ path: 'movieId' }, { path: 'theatreId' }, { path: 'screenId' }],
      },
      { path: 'bookingId' },
    ]);

    res.json(tx);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching receipt.', error: error.message });
  }
});

module.exports = router;
