const http = require('http');
const mongoose = require('mongoose');
const { app } = require('./server');

const request = (method, path, body = null, token = null) => {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const options = {
      hostname: 'localhost',
      port: 5000,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let responseBody = '';
      res.on('data', (chunk) => (responseBody += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(responseBody) });
        } catch {
          resolve({ status: res.statusCode, raw: responseBody });
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(data);
    req.end();
  });
};

const runPaymentTests = async () => {
  console.log('========================================================');
  console.log('  CinePay Payment Gateway & End-to-End Test Suite');
  console.log('========================================================\n');

  let temporaryServer = null;
  let passed = 0;
  let failed = 0;

  const assert = (name, condition, detail = '') => {
    if (condition) {
      passed++;
      console.log(`✅ ${name}${detail ? ` — ${detail}` : ''}`);
    } else {
      failed++;
      console.error(`❌ ${name}${detail ? ` — ${detail}` : ''}`);
    }
  };

  try {
    try {
      await request('GET', '/api/health');
    } catch {
      if (mongoose.connection.readyState !== 1) {
        await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cineledger');
      }
      await new Promise((resolve) => {
        temporaryServer = app.listen(5000, resolve);
      });
    }

    // Login as Customer & Admin
    const custLogin = await request('POST', '/api/auth/login', {
      email: 'customer@gmail.com',
      password: 'customer123',
    });
    const custToken = custLogin.data.token;
    assert('1. Customer Authentication', custLogin.status === 200 && !!custToken);

    const adminLogin = await request('POST', '/api/auth/login', {
      email: 'admin@cineledger.com',
      password: 'admin123',
    });
    const adminToken = adminLogin.data.token;
    assert('2. Super Admin Authentication', adminLogin.status === 200 && !!adminToken);

    // Pick a show & 2 unbooked seats
    const showsRes = await request('GET', '/api/shows');
    const targetShow = showsRes.data[0];
    const candidates = ['G3', 'G4', 'G5', 'G6', 'H3', 'H4', 'H5', 'H6', 'H7', 'H8'];
    const freeSeats = candidates.filter((s) => !targetShow.bookedSeats?.includes(s));
    const seats = freeSeats.slice(0, 2);
    assert('3. Unbooked Seats Located', seats.length === 2, `Seats: ${seats.join(', ')}`);

    // Validate promo code
    const promoRes = await request(
      'POST',
      '/api/payments/validate-promo',
      { showId: targetShow._id, seatIds: seats, promoCode: 'FLAT100' },
      custToken
    );
    assert(
      '4. Promo Code Validation (FLAT100)',
      promoRes.status === 200 && promoRes.data.pricing?.discountAmount === 100,
      `Final: ₹${promoRes.data.pricing?.finalAmount}`
    );

    // Create Order
    const orderRes = await request(
      'POST',
      '/api/payments/create-order',
      { showId: targetShow._id, seatIds: seats, promoCode: 'FLAT100' },
      custToken
    );
    const orderId = orderRes.data.orderId;
    assert('5. Create Payment Order', orderRes.status === 201 && orderId?.startsWith('order_CL_'), orderId);

    // Test Payment Failure (Declined Test Card ending in 0002)
    const failRes = await request(
      'POST',
      '/api/payments/verify-and-capture',
      {
        orderId,
        method: 'CARD',
        paymentDetails: { cardNumber: '4000000000000002', expiry: '12/28', cvv: '999', cardHolder: 'Test' },
      },
      custToken
    );
    assert('6. Declined Card Handling (402 + Retryable)', failRes.status === 402 && failRes.data.canRetry === true);

    // Retry Payment & Capture with Valid Visa
    const captureRes = await request(
      'POST',
      '/api/payments/verify-and-capture',
      {
        orderId,
        method: 'CARD',
        paymentDetails: { cardNumber: '4242424242424242', expiry: '12/28', cvv: '789', cardHolder: 'Manideep Sai' },
      },
      custToken
    );
    assert(
      '7. Retry & Capture Payment + Issue HMAC Ticket',
      captureRes.status === 201 &&
        captureRes.data.transaction?.status === 'CAPTURED' &&
        !!captureRes.data.ticket?.hmacSignature,
      `PayID: ${captureRes.data.transaction?.paymentId}, Ticket: ${captureRes.data.ticket?.ticketId}`
    );

    const createdBookingId = captureRes.data.booking?._id;
    const createdTicketId = captureRes.data.ticket?.ticketId;

    // Verify Ticket Detail Endpoint returns HMAC Verified
    const ticketDetail = await request('GET', `/api/tickets/${createdTicketId}`);
    assert(
      '8. Ticket Detail HMAC Verification',
      ticketDetail.status === 200 && ticketDetail.data.hmacVerified === true
    );

    // Verify Customer Transactions History
    const myTx = await request('GET', '/api/payments/my-transactions', null, custToken);
    assert(
      '9. Customer Transactions History',
      myTx.status === 200 && Array.isArray(myTx.data) && myTx.data.some((t) => t.orderId === orderId)
    );

    // Verify Admin Gateway Ledger
    const ledger = await request('GET', '/api/payments/ledger', null, adminToken);
    assert(
      '10. Super Admin Payment Gateway Ledger',
      ledger.status === 200 && ledger.data.summary?.capturedTotal > 0
    );

    // Cancel & Instant Refund -> Releases Seats
    const refundRes = await request('POST', `/api/payments/refund/${createdBookingId}`, {}, custToken);
    assert(
      '11. Booking Cancellation & Instant Refund',
      refundRes.status === 200 && refundRes.data.booking?.status === 'CANCELLED' && refundRes.data.refundAmount > 0,
      `Refund ID: ${refundRes.data.refundId}, ₹${refundRes.data.refundAmount}`
    );

    // Confirm seats were released on Show
    const updatedShow = await request('GET', `/api/shows/${targetShow._id}`);
    const seatsReleased = seats.every((s) => !updatedShow.data.bookedSeats?.includes(s));
    assert('12. Seats Released After Refund', seatsReleased);

    // Profile Update Persistence
    const profileRes = await request('PUT', '/api/auth/profile', { name: 'Manideep Sai', phone: '+919876543210' }, custToken);
    assert('13. User Profile Update Persistence', profileRes.status === 200 && profileRes.data.user?.phone === '+919876543210');

    console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error('Payment Test Suite Exception:', err);
    process.exitCode = 1;
  } finally {
    if (temporaryServer) {
      await new Promise((resolve) => temporaryServer.close(resolve));
      await mongoose.disconnect();
    }
  }
};

runPaymentTests();
