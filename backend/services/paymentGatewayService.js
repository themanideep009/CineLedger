const crypto = require('crypto');

const PAYMENT_GATEWAY_SECRET =
  process.env.PAYMENT_GATEWAY_SECRET ||
  process.env.JWT_SECRET ||
  'cinepay_gateway_hmac_secret_2026';

const TICKET_HMAC_SECRET =
  process.env.TICKET_HMAC_SECRET ||
  process.env.JWT_SECRET ||
  'cineledger_ticket_hmac_secret_2026';

/**
 * Supported Promo Codes matching OffersModal & CineBot AI
 */
const PROMO_CATALOG = {
  CINELEDGER50: {
    code: 'CINELEDGER50',
    type: 'PERCENT',
    value: 50,
    maxDiscount: 200,
    minSeats: 1,
    description: '50% OFF up to ₹200 on stage plays & movie bookings',
  },
  FLAT100: {
    code: 'FLAT100',
    type: 'FLAT',
    value: 100,
    maxDiscount: 100,
    minSeats: 2,
    description: 'Flat ₹100 instant discount on 2 or more seats',
  },
  HDFC200: {
    code: 'HDFC200',
    type: 'FLAT',
    value: 200,
    maxDiscount: 200,
    minSeats: 2,
    description: '₹200 instant discount with HDFC Cards (2+ seats)',
  },
  PRODUCERVIP: {
    code: 'PRODUCERVIP',
    type: 'ZERO_FEE',
    value: 0,
    maxDiscount: 250,
    minSeats: 1,
    description: 'Zero convenience fee on your seat booking',
  },
  CINEGREEN50: {
    code: 'CINEGREEN50',
    type: 'PERCENT',
    value: 50,
    maxDiscount: 150,
    minSeats: 1,
    description: '50% OFF up to ₹150 instant voucher',
  },
  WEEKEND20: {
    code: 'WEEKEND20',
    type: 'FLAT',
    value: 100,
    maxDiscount: 100,
    minSeats: 2,
    description: 'Flat ₹100 OFF on 2 or more seats',
  },
  FIRSTCINE: {
    code: 'FIRSTCINE',
    type: 'FLAT',
    value: 75,
    maxDiscount: 75,
    minSeats: 1,
    description: 'Flat ₹75 welcome discount',
  },
};

function generateGatewayId(prefix) {
  const randomPart = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `${prefix}_${randomPart}`;
}

/**
 * Computes itemized pricing breakdown for an order
 */
function calculateOrderPricing({ seatPrice, seatIds = [], promoCode = '', source = 'online' }) {
  const seatCount = seatIds.length;
  const baseAmount = Math.round(seatPrice * seatCount);

  // Counter bookings have 0 convenience fee
  let convenienceFee = source === 'counter' ? 0 : Math.round(seatCount * 18);
  let gstAmount = source === 'counter' ? 0 : Math.round(convenienceFee * 0.18);

  let discountAmount = 0;
  let appliedPromo = '';
  let promoMessage = '';

  const normalizedCode = (promoCode || '').trim().toUpperCase();
  if (normalizedCode) {
    const promo = PROMO_CATALOG[normalizedCode];
    if (!promo) {
      return { error: `Invalid promo code "${normalizedCode}".` };
    }
    if (seatCount < promo.minSeats) {
      return {
        error: `Promo code ${promo.code} requires at least ${promo.minSeats} seats.`,
      };
    }

    if (promo.type === 'PERCENT') {
      discountAmount = Math.min(promo.maxDiscount, Math.round((baseAmount * promo.value) / 100));
    } else if (promo.type === 'FLAT') {
      discountAmount = Math.min(baseAmount, promo.value);
    } else if (promo.type === 'ZERO_FEE') {
      discountAmount = convenienceFee + gstAmount;
      convenienceFee = 0;
      gstAmount = 0;
    }

    appliedPromo = promo.code;
    promoMessage = promo.description;
  }

  const finalAmount = Math.max(1, baseAmount + convenienceFee + gstAmount - discountAmount);

  return {
    baseAmount,
    convenienceFee,
    gstAmount,
    discountAmount,
    appliedPromo,
    promoMessage,
    finalAmount,
  };
}

/**
 * Generates HMAC-SHA256 signature for Payment Gateway verification
 */
function generatePaymentSignature({ orderId, paymentId, finalAmount, currency = 'INR' }) {
  const payload = `${orderId}|${paymentId}|${finalAmount}|${currency}`;
  return crypto.createHmac('sha256', PAYMENT_GATEWAY_SECRET).update(payload).digest('hex');
}

function verifyPaymentSignature({ orderId, paymentId, finalAmount, currency = 'INR', signature }) {
  if (!signature) return false;
  const expected = generatePaymentSignature({ orderId, paymentId, finalAmount, currency });
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Generates and verifies HMAC-SHA256 signature for Digital QR Entry Ticket
 */
function generateTicketHmac({ ticketId, bookingId, showId, seatIds }) {
  const payload = `${ticketId}|${String(bookingId)}|${String(showId)}|${(seatIds || []).join(',')}`;
  return crypto.createHmac('sha256', TICKET_HMAC_SECRET).update(payload).digest('hex');
}

function verifyTicketHmac({ ticketId, bookingId, showId, seatIds, hmacSignature }) {
  if (!hmacSignature) return true; // Legacy compatibility if older seeded ticket lacks hash
  const expected = generateTicketHmac({ ticketId, bookingId, showId, seatIds });
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(hmacSignature, 'hex'));
  } catch {
    return false;
  }
}

/**
 * Luhn Algorithm validation for Credit/Debit card numbers
 */
function isValidLuhn(cardNumberDigits) {
  if (!/^\d{13,19}$/.test(cardNumberDigits)) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = cardNumberDigits.length - 1; i >= 0; i--) {
    let digit = parseInt(cardNumberDigits.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function detectCardBrand(digits) {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RuPay';
  if (/^3[47]/.test(digits)) return 'Amex';
  return 'Card';
}

/**
 * Validates and authorizes payment instrument inputs (Sandbox Gateway Processor)
 */
function authorizePaymentInstrument({ method, paymentDetails = {} }) {
  const normalizedMethod = (method || 'UPI').toUpperCase();

  if (paymentDetails.simulateFailure) {
    return {
      authorized: false,
      failureReason: 'Transaction declined by issuing bank (Simulated Gateway Decline). Please retry or choose another method.',
    };
  }

  if (normalizedMethod === 'UPI') {
    const vpa = (paymentDetails.upiId || 'qr-scan@upi').trim();
    if (vpa.toLowerCase().includes('fail')) {
      return {
        authorized: false,
        failureReason: `UPI collect request failed for VPA "${vpa}". Insufficient balance or user declined.`,
      };
    }
    if (vpa !== 'qr-scan@upi' && !/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/.test(vpa)) {
      return {
        authorized: false,
        failureReason: 'Invalid UPI ID format. Expected format like name@okaxis or name@ybl.',
      };
    }
    return {
      authorized: true,
      methodDetails: {
        type: 'UPI',
        vpa,
        upiApp: paymentDetails.upiApp || (vpa === 'qr-scan@upi' ? 'Dynamic UPI QR' : 'UPI Collect'),
      },
    };
  }

  if (normalizedMethod === 'CARD') {
    const rawDigits = (paymentDetails.cardNumber || '').replace(/\D/g, '');
    if (rawDigits.endsWith('0002')) {
      return {
        authorized: false,
        failureReason: 'Card ending in 0002 was declined by issuer (Do Not Honor).',
      };
    }
    if (!isValidLuhn(rawDigits)) {
      return {
        authorized: false,
        failureReason: 'Invalid card number. Failed Luhn checksum verification.',
      };
    }
    const expiry = (paymentDetails.expiry || '').trim();
    const expMatch = /^(\d{2})\/(\d{2})$/.exec(expiry);
    if (!expMatch) {
      return { authorized: false, failureReason: 'Invalid card expiry format. Use MM/YY.' };
    }
    const expMonth = parseInt(expMatch[1], 10);
    const expYear = 2000 + parseInt(expMatch[2], 10);
    const now = new Date();
    if (expMonth < 1 || expMonth > 12 || expYear < now.getFullYear() || (expYear === now.getFullYear() && expMonth < now.getMonth() + 1)) {
      return { authorized: false, failureReason: 'Card has expired. Please use an active card.' };
    }
    const cvv = (paymentDetails.cvv || '').trim();
    if (!/^\d{3,4}$/.test(cvv)) {
      return { authorized: false, failureReason: 'Invalid 3 or 4 digit CVV.' };
    }
    return {
      authorized: true,
      methodDetails: {
        type: 'CARD',
        brand: detectCardBrand(rawDigits),
        last4: rawDigits.slice(-4),
        cardHolder: (paymentDetails.cardHolder || 'Cardholder').trim(),
      },
    };
  }

  if (normalizedMethod === 'NETBANKING') {
    const bankName = (paymentDetails.bankName || 'HDFC Bank').trim();
    if (bankName.toLowerCase().includes('fail')) {
      return { authorized: false, failureReason: 'NetBanking gateway session timed out at bank portal.' };
    }
    return {
      authorized: true,
      methodDetails: {
        type: 'NETBANKING',
        bankName,
        reference: generateGatewayId('NB'),
      },
    };
  }

  if (normalizedMethod === 'WALLET') {
    const walletProvider = (paymentDetails.walletProvider || 'Paytm Wallet').trim();
    return {
      authorized: true,
      methodDetails: {
        type: 'WALLET',
        walletProvider,
      },
    };
  }

  if (normalizedMethod === 'CASH') {
    return {
      authorized: true,
      methodDetails: { type: 'CASH', desk: 'Box-Office Counter POS' },
    };
  }

  return {
    authorized: false,
    failureReason: `Unsupported payment method: ${normalizedMethod}`,
  };
}

module.exports = {
  PROMO_CATALOG,
  generateGatewayId,
  calculateOrderPricing,
  generatePaymentSignature,
  verifyPaymentSignature,
  generateTicketHmac,
  verifyTicketHmac,
  authorizePaymentInstrument,
};
