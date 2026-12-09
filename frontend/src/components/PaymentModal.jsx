import React, { useState, useEffect, useCallback } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CreditCard,
  QrCode,
  Building2,
  Wallet,
  CheckCircle2,
  Lock,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  X,
  Tag,
  AlertTriangle,
  Sparkles,
  Receipt,
} from 'lucide-react';

export const PaymentModal = ({
  isOpen,
  onClose,
  onPaymentSuccess,
  onSeatConflict,
  totalAmount,
  showId,
  showTitle,
  seats = [],
  customerName,
  customerEmail,
  customerPhone,
}) => {
  const [activeTab, setActiveTab] = useState('upi'); // 'upi', 'card', 'netbanking', 'wallet'

  // Gateway Order & Pricing State
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [pricing, setPricing] = useState(null);
  const [availablePromos, setAvailablePromos] = useState([]);

  // Promo Code State
  const [promoInput, setPromoInput] = useState('');
  const [promoApplying, setPromoApplying] = useState(false);
  const [promoStatus, setPromoStatus] = useState(null); // { type: 'success' | 'error', text: string }

  // UPI State
  const [upiMode, setUpiMode] = useState('qr'); // 'qr' | 'vpa'
  const [upiId, setUpiId] = useState('');
  const [upiApp, setUpiApp] = useState('Google Pay');

  // Card State
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [cardHolder, setCardHolder] = useState('');

  // NetBanking & Wallet State
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');
  const [selectedWallet, setSelectedWallet] = useState('Paytm Wallet');

  // Processing & Completion State
  const [isProcessing, setIsProcessing] = useState(false);
  const [gatewayError, setGatewayError] = useState('');
  const [capturedTx, setCapturedTx] = useState(null);

  const initializeOrder = useCallback(async () => {
    if (!isOpen || !showId || seats.length === 0) return;

    setOrderLoading(true);
    setGatewayError('');
    setCapturedTx(null);
    setPromoStatus(null);
    setPromoInput('');

    try {
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({
          showId,
          seatIds: seats,
          customerName,
          customerEmail,
          customerPhone,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 && onSeatConflict) {
          onSeatConflict(data.message);
          return;
        }
        throw new Error(data.message || 'Could not initialize payment order.');
      }

      setOrderId(data.orderId);
      setPricing(data.pricing);
      setAvailablePromos(data.availablePromos || []);
    } catch (err) {
      setGatewayError(err.message || 'Payment gateway connection failed.');
    } finally {
      setOrderLoading(false);
    }
  }, [isOpen, showId, seats, customerName, customerEmail, customerPhone, onSeatConflict]);

  useEffect(() => {
    if (isOpen) {
      initializeOrder();
    }
  }, [isOpen, initializeOrder]);

  if (!isOpen) return null;

  const detectCardBrand = (num) => {
    const digits = num.replace(/\D/g, '');
    if (/^4/.test(digits)) return 'VISA';
    if (/^(5[1-5]|2[2-7])/.test(digits)) return 'MASTERCARD';
    if (/^(60|65|81|82)/.test(digits)) return 'RUPAY';
    return null;
  };

  const formatCardNumber = (val) => {
    const digits = val.replace(/\D/g, '').slice(0, 16);
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  };

  const formatExpiry = (val) => {
    const digits = val.replace(/\D/g, '').slice(0, 4);
    if (digits.length >= 3) {
      return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    return digits;
  };

  const handleApplyPromo = async (codeOverride) => {
    const code = (codeOverride !== undefined ? codeOverride : promoInput).trim().toUpperCase();
    if (!code) {
      setPromoStatus(null);
      return;
    }

    setPromoApplying(true);
    setPromoStatus(null);
    try {
      const res = await fetch('/api/payments/validate-promo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({ showId, seatIds: seats, promoCode: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPromoStatus({ type: 'error', text: data.message || 'Invalid promo code.' });
      } else {
        setPricing(data.pricing);
        setPromoInput(code);
        setPromoStatus({
          type: 'success',
          text: `${code} applied! Saved ₹${data.pricing.discountAmount}`,
        });
      }
    } catch {
      setPromoStatus({ type: 'error', text: 'Failed to validate promo code.' });
    } finally {
      setPromoApplying(false);
    }
  };

  const handleClearPromo = async () => {
    setPromoInput('');
    setPromoStatus(null);
    try {
      const res = await fetch('/api/payments/validate-promo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({ showId, seatIds: seats, promoCode: '' }),
      });
      if (res.ok) {
        const data = await res.json();
        setPricing(data.pricing);
      }
    } catch {}
  };

  const handleTestCardAutofill = () => {
    setCardNumber('4242 4242 4242 4242');
    setExpiry('12/28');
    setCvv('789');
    setCardHolder(customerName || 'Manideep Sai');
  };

  const handleDeclineCardAutofill = () => {
    setCardNumber('4000 0000 0000 0002');
    setExpiry('12/28');
    setCvv('999');
    setCardHolder('Declined Test Card');
  };

  const handleProcessPayment = async (e, simulateFailure = false) => {
    if (e) e.preventDefault();
    if (!orderId) return;

    setGatewayError('');
    setIsProcessing(true);

    let paymentDetails = { simulateFailure };
    if (activeTab === 'upi') {
      paymentDetails = {
        ...paymentDetails,
        upiId: upiMode === 'vpa' ? upiId : 'qr-scan@upi',
        upiApp: upiMode === 'qr' ? `Dynamic QR (${upiApp})` : upiApp,
      };
    } else if (activeTab === 'card') {
      paymentDetails = {
        ...paymentDetails,
        cardNumber,
        expiry,
        cvv,
        cardHolder,
      };
    } else if (activeTab === 'netbanking') {
      paymentDetails = {
        ...paymentDetails,
        bankName: selectedBank,
      };
    } else if (activeTab === 'wallet') {
      paymentDetails = {
        ...paymentDetails,
        walletProvider: selectedWallet,
      };
    }

    try {
      const res = await fetch('/api/payments/verify-and-capture', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({
          orderId,
          method: activeTab.toUpperCase(),
          paymentDetails,
          promoCode: pricing?.appliedPromo || '',
          customerName,
          customerEmail,
          customerPhone,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (res.status === 409 && data.conflict) {
          if (onSeatConflict) {
            onSeatConflict(data.message);
            return;
          }
        }
        throw new Error(data.failureReason || data.message || 'Payment authorization failed.');
      }

      setCapturedTx(data.transaction);
      setIsProcessing(false);

      setTimeout(() => {
        onPaymentSuccess(data);
      }, 1300);
    } catch (err) {
      setIsProcessing(false);
      setGatewayError(err.message || 'Payment failed. Please try again.');
    }
  };

  const payableAmount = pricing ? pricing.finalAmount : totalAmount;
  const cardBrand = detectCardBrand(cardNumber);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
      <div className="relative w-full max-w-xl bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-2xl max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-900 text-white flex items-center justify-between shrink-0 pr-12">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-white text-[11px] font-semibold mb-1">
              <ShieldCheck className="w-3.5 h-3.5" /> CinePay 256-Bit HMAC Gateway
            </div>
            <h2 className="text-xl font-black text-white">Secure Checkout</h2>
            <p className="text-xs text-emerald-100 mt-0.5">
              {showTitle} • <span className="text-white font-bold">{seats.join(', ')}</span>
            </p>
            {orderId && (
              <p className="text-[10px] font-mono text-emerald-200/90 mt-0.5">Order: {orderId}</p>
            )}
          </div>

          <div className="text-right">
            <span className="text-xs text-emerald-100 block">Total Payable</span>
            <span className="text-2xl font-black text-white">₹{payableAmount}</span>
          </div>

          <button
            onClick={onClose}
            disabled={isProcessing}
            className="absolute top-4 right-4 p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1">
          {/* Initializing Order State */}
          {orderLoading && (
            <div className="p-12 text-center space-y-4 bg-white">
              <RefreshCw className="w-10 h-10 text-emerald-600 animate-spin mx-auto" />
              <h3 className="text-base font-bold text-slate-900">Initializing CinePay Order...</h3>
              <p className="text-xs text-slate-500">Validating seat locks & computing GST breakdown</p>
            </div>
          )}

          {/* Processing State Overlay */}
          {!orderLoading && isProcessing && (
            <div className="p-12 text-center space-y-4 bg-white">
              <RefreshCw className="w-12 h-12 text-emerald-600 animate-spin mx-auto" />
              <h3 className="text-lg font-bold text-slate-900">Authorizing & Verifying Signature...</h3>
              <p className="text-xs text-slate-500">
                Communicating with bank server & executing SHA-256 HMAC verification. Do not refresh.
              </p>
            </div>
          )}

          {/* Success Completed Overlay */}
          {!orderLoading && !isProcessing && capturedTx && (
            <div className="p-10 text-center space-y-4 bg-white">
              <CheckCircle2 className="w-16 h-16 text-emerald-600 mx-auto animate-bounce" />
              <h3 className="text-xl font-black text-slate-900">Payment Captured & Verified!</h3>
              <div className="inline-block px-4 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-mono text-emerald-800 space-y-1">
                <div>Payment ID: <strong>{capturedTx.paymentId}</strong></div>
                <div>Amount Paid: <strong>₹{capturedTx.finalAmount}</strong> ({capturedTx.method})</div>
              </div>
              <p className="text-xs text-emerald-700 font-semibold">
                Issuing cryptographic QR entry pass & sending Email/WhatsApp...
              </p>
            </div>
          )}

          {/* Normal Checkout Body */}
          {!orderLoading && !isProcessing && !capturedTx && (
            <div className="divide-y divide-slate-100">
              {/* Itemized Fare Summary & Promo Bar */}
              {pricing && (
                <div className="p-4 sm:p-5 bg-slate-50/80 space-y-3 text-xs">
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span className="flex items-center gap-1.5">
                      <Receipt className="w-4 h-4 text-emerald-600" /> Fare Breakdown ({seats.length} seat{seats.length > 1 ? 's' : ''})
                    </span>
                    <span className="text-emerald-700 font-black">₹{pricing.finalAmount}</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-white p-2.5 rounded-xl border border-slate-200">
                    <div>
                      <span className="text-slate-400 block">Ticket Fare</span>
                      <span className="font-bold text-slate-900">₹{pricing.baseAmount}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Convenience Fee</span>
                      <span className="font-bold text-slate-900">₹{pricing.convenienceFee}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">GST (18% on fee)</span>
                      <span className="font-bold text-slate-900">₹{pricing.gstAmount}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Promo Savings</span>
                      <span className="font-bold text-emerald-600">-₹{pricing.discountAmount}</span>
                    </div>
                  </div>

                  {/* Promo Code Input */}
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          placeholder="Have a promo code? (e.g. CINELEDGER50, FLAT100)"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                          className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                      {pricing.appliedPromo ? (
                        <button
                          type="button"
                          onClick={handleClearPromo}
                          className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-xl text-xs cursor-pointer"
                        >
                          Remove
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApplyPromo()}
                          disabled={promoApplying || !promoInput.trim()}
                          className="px-4 py-2 bg-slate-900 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
                        >
                          {promoApplying ? '...' : 'Apply'}
                        </button>
                      )}
                    </div>

                    {promoStatus && (
                      <div
                        className={`text-[11px] font-bold px-2.5 py-1.5 rounded-lg ${
                          promoStatus.type === 'success'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-100 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {promoStatus.text}
                      </div>
                    )}

                    {/* Quick Apply Chips */}
                    {availablePromos.length > 0 && !pricing.appliedPromo && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-emerald-600" /> Quick Offers:
                        </span>
                        {availablePromos.slice(0, 4).map((p) => (
                          <button
                            key={p.code}
                            type="button"
                            onClick={() => handleApplyPromo(p.code)}
                            title={p.description}
                            className="px-2 py-0.5 bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 font-mono font-bold text-[10px] rounded-md cursor-pointer transition-colors"
                          >
                            {p.code}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Gateway Error / Decline Alert */}
              {gatewayError && (
                <div className="m-4 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-xs text-rose-800">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-extrabold text-rose-900">Payment Declined / Error</div>
                    <div className="font-medium mt-0.5">{gatewayError}</div>
                  </div>
                </div>
              )}

              {/* Payment Method Tabs */}
              <div>
                <div className="flex border-b border-slate-200 bg-slate-50 text-xs">
                  {[
                    { id: 'upi', label: 'UPI / QR', icon: <QrCode className="w-3.5 h-3.5" /> },
                    { id: 'card', label: 'Card', icon: <CreditCard className="w-3.5 h-3.5" /> },
                    { id: 'netbanking', label: 'NetBanking', icon: <Building2 className="w-3.5 h-3.5" /> },
                    { id: 'wallet', label: 'Wallets', icon: <Wallet className="w-3.5 h-3.5" /> },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id);
                        setGatewayError('');
                      }}
                      className={`flex-1 py-3 font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        activeTab === tab.id
                          ? 'text-emerald-700 border-b-2 border-emerald-600 bg-white font-extrabold'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {tab.icon} {tab.label}
                    </button>
                  ))}
                </div>

                {/* Form Body */}
                <form onSubmit={(e) => handleProcessPayment(e, false)} className="p-5 sm:p-6 space-y-5 text-xs">
                  {activeTab === 'upi' && (
                    <div className="space-y-4">
                      <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                        <button
                          type="button"
                          onClick={() => setUpiMode('qr')}
                          className={`flex-1 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-all ${
                            upiMode === 'qr' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'
                          }`}
                        >
                          Scan Dynamic UPI QR
                        </button>
                        <button
                          type="button"
                          onClick={() => setUpiMode('vpa')}
                          className={`flex-1 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-all ${
                            upiMode === 'vpa' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'
                          }`}
                        >
                          Enter UPI ID / VPA
                        </button>
                      </div>

                      {upiMode === 'qr' ? (
                        <div className="text-center space-y-3">
                          <div className="inline-block p-3.5 rounded-2xl bg-white shadow-lg border border-slate-200">
                            <QRCodeSVG
                              value={`upi://pay?pa=cineledger@icici&pn=CineLedger&tr=${orderId}&am=${payableAmount}&cu=INR`}
                              size={140}
                            />
                          </div>
                          <p className="text-slate-600 text-xs font-medium">
                            Scan with <span className="text-emerald-700 font-extrabold">GPay, PhonePe, Paytm</span> to approve ₹{payableAmount}
                          </p>
                          <div className="flex justify-center gap-2">
                            {['Google Pay', 'PhonePe', 'Paytm'].map((app) => (
                              <button
                                key={app}
                                type="button"
                                onClick={() => setUpiApp(app)}
                                className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                  upiApp === app
                                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                                }`}
                              >
                                {app}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex justify-between items-center">
                            <label className="text-slate-700 font-bold">Enter UPI ID / VPA</label>
                            <button
                              type="button"
                              onClick={() => setUpiId('manideep@okaxis')}
                              className="text-[11px] text-emerald-700 font-extrabold hover:underline cursor-pointer"
                            >
                              ⚡ Fill Test UPI
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder="yourname@okaxis or 9876543210@ybl"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            required
                            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-sm focus:ring-2 focus:ring-emerald-500"
                          />
                          <p className="text-[11px] text-slate-500">
                            Tip: Enter <code className="bg-slate-100 px-1 rounded">fail@upi</code> to test payment failure handling.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'card' && (
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <label className="block text-slate-700 font-bold">
                          Card Number {cardBrand && <span className="ml-2 px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[10px] font-black">{cardBrand}</span>}
                        </label>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={handleDeclineCardAutofill}
                            className="text-[10px] text-rose-600 hover:underline font-bold cursor-pointer"
                          >
                            Test Decline
                          </button>
                          <button
                            type="button"
                            onClick={handleTestCardAutofill}
                            className="text-[10px] text-emerald-700 hover:underline font-extrabold cursor-pointer"
                          >
                            ⚡ Auto-fill Visa
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        placeholder="4242 4242 4242 4242"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                        required
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-sm focus:ring-2 focus:ring-emerald-500"
                      />

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-slate-700 font-bold mb-1">Expiry (MM/YY)</label>
                          <input
                            type="text"
                            placeholder="12/28"
                            maxLength={5}
                            value={expiry}
                            onChange={(e) => setExpiry(formatExpiry(e.target.value))}
                            required
                            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-sm focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-700 font-bold mb-1">CVV</label>
                          <input
                            type="password"
                            placeholder="789"
                            maxLength={4}
                            value={cvv}
                            onChange={(e) => setCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            required
                            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-mono text-sm focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-slate-700 font-bold mb-1">Cardholder Name</label>
                        <input
                          type="text"
                          placeholder="Manideep Sai"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value)}
                          required
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm font-medium focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  )}

                  {activeTab === 'netbanking' && (
                    <div className="space-y-3">
                      <label className="block text-slate-700 font-bold">Select Popular Indian Bank</label>
                      <div className="grid grid-cols-2 gap-2">
                        {['HDFC Bank', 'State Bank of India', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'Yes Bank'].map(
                          (bank) => (
                            <button
                              key={bank}
                              type="button"
                              onClick={() => setSelectedBank(bank)}
                              className={`p-3 rounded-xl border text-left font-bold text-xs cursor-pointer transition-all ${
                                selectedBank === bank
                                  ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              🏦 {bank}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {activeTab === 'wallet' && (
                    <div className="space-y-3">
                      <label className="block text-slate-700 font-bold">Select Digital Wallet</label>
                      <div className="grid grid-cols-2 gap-2">
                        {['Paytm Wallet', 'PhonePe Wallet', 'Amazon Pay', 'CineCoins Wallet'].map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => setSelectedWallet(w)}
                            className={`p-3 rounded-xl border text-left font-bold text-xs cursor-pointer transition-all ${
                              selectedWallet === w
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-xs'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            💼 {w}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <button
                      type="submit"
                      disabled={!orderId}
                      className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-sm rounded-xl shadow-lg shadow-emerald-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Lock className="w-4 h-4" /> Pay & Authorize ₹{payableAmount} <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleProcessPayment(null, true)}
                      disabled={!orderId}
                      className="w-full py-2 text-[11px] font-bold text-slate-500 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      Simulate Gateway Decline (Test Failure & Retry Flow)
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
