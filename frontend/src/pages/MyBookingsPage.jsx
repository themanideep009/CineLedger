import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Ticket,
  Clock,
  Building2,
  QrCode,
  ArrowRight,
  Mail,
  MessageSquare,
  RotateCcw,
  Receipt,
  CheckCircle2,
  XCircle,
  CreditCard,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';

export const MyBookingsPage = () => {
  const [activeTab, setActiveTab] = useState('bookings'); // 'bookings' | 'transactions'
  const [items, setItems] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [resendingId, setResendingId] = useState(null);
  const [refundingId, setRefundingId] = useState(null);
  const [confirmCancelBooking, setConfirmCancelBooking] = useState(null);
  const { addToast } = useToast();

  const fetchAllData = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('cineledger_token');
      const headers = { Authorization: `Bearer ${token}` };

      const [bookingsRes, txRes] = await Promise.all([
        fetch('/api/bookings/my-bookings', { headers }),
        fetch('/api/payments/my-transactions', { headers }),
      ]);

      if (bookingsRes.ok) {
        const bData = await bookingsRes.json();
        setItems(bData);
      }
      if (txRes.ok) {
        const tData = await txRes.json();
        setTransactions(tData);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const handleResendNotifications = async (bookingId) => {
    try {
      setResendingId(bookingId);
      const res = await fetch(`/api/bookings/${bookingId}/send-notifications`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
      });

      if (!res.ok) throw new Error('Failed to dispatch notifications');
      await res.json();

      addToast({
        title: 'Ticket Dispatched! 🎟️',
        message: 'Ticket details sent to your registered Email & WhatsApp number.',
        type: 'success',
      });
    } catch (err) {
      addToast({
        title: 'Dispatch Failed',
        message: err.message,
        type: 'error',
      });
    } finally {
      setResendingId(null);
    }
  };

  const handleCancelAndRefund = async (booking) => {
    try {
      setRefundingId(booking._id);
      const res = await fetch(`/api/payments/refund/${booking._id}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Refund failed');

      addToast({
        title: 'Booking Cancelled & Refunded 💸',
        message: data.message,
        type: 'success',
      });
      setConfirmCancelBooking(null);
      await fetchAllData();
    } catch (err) {
      addToast({
        title: 'Cancellation Failed',
        message: err.message,
        type: 'error',
      });
    } finally {
      setRefundingId(null);
    }
  };

  const openWhatsAppShare = (booking, ticket) => {
    const movieTitle = booking.showId?.movieId?.title || 'Movie Ticket';
    const venue = booking.showId?.theatreId?.name || 'PVR Cinema';
    const seats = booking.seatIds ? booking.seatIds.join(', ') : 'Seats';
    const ticketCode = ticket?.ticketId || 'CL-TICKET';

    const waText = `🎬 *CineLedger Ticket Confirmation*\n\nHi! Here is my confirmed movie ticket pass 🎟️\n\n🎥 *Movie*: ${movieTitle}\n📍 *Venue*: ${venue}\n💺 *Seats*: ${seats}\n💵 *Total*: ₹${booking.totalAmount}\n🆔 *Ticket Code*: ${ticketCode}\n\n📲 *View QR Pass*: ${window.location.origin}/ticket/${ticketCode}`;
    const cleanPhone = (booking.customerPhone || '').replace(/[^\d]/g, '');
    const waUrl = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(waText)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`;

    window.open(waUrl, '_blank');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 flex items-center gap-2.5">
            <Ticket className="w-7 h-7 text-emerald-600" /> My Bookings & CinePay Receipts
          </h1>
          <p className="text-sm font-medium text-slate-600 mt-1">
            View QR passes, manage instant 90% cancellation refunds, and inspect payment gateway receipts
          </p>
        </div>

        {/* Sub-tabs */}
        <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold self-start">
          <button
            onClick={() => setActiveTab('bookings')}
            className={`px-4 py-2 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'bookings' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Ticket className="w-3.5 h-3.5" /> Tickets ({items.length})
          </button>
          <button
            onClick={() => setActiveTab('transactions')}
            className={`px-4 py-2 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'transactions' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" /> Payment Ledger ({transactions.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-16 text-slate-500 font-semibold">Loading your tickets and payment history...</div>
      ) : activeTab === 'bookings' ? (
        items.length === 0 ? (
          <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 shadow-sm space-y-3">
            <Ticket className="w-12 h-12 text-emerald-600/40 mx-auto" />
            <h2 className="text-lg font-extrabold text-slate-900">No Bookings Found</h2>
            <p className="text-xs text-slate-500">You haven't reserved any movie tickets yet.</p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs shadow-md shadow-emerald-600/20 transition-all mt-2"
            >
              Browse Now Showing Movies <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {items.map(({ booking, ticket }) => {
              const show = booking.showId;
              const isCancelled = booking.status === 'CANCELLED';
              const isUsed = ticket?.status === 'USED';

              return (
                <div
                  key={booking._id}
                  className={`bg-white p-6 rounded-2xl border shadow-md transition-all flex flex-col md:flex-row md:items-center justify-between gap-6 ${
                    isCancelled
                      ? 'border-rose-200 bg-rose-50/30 opacity-90'
                      : 'border-slate-200 hover:shadow-lg hover:border-emerald-500/50'
                  }`}
                >
                  <div className="space-y-3 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-extrabold px-3 py-1 rounded-full border ${
                          isCancelled
                            ? 'bg-rose-100 text-rose-800 border-rose-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {isCancelled ? 'CANCELLED & REFUNDED' : `${booking.source?.toUpperCase() || 'ONLINE'} CONFIRMED`}
                      </span>
                      <span className="text-xs font-semibold text-slate-500">
                        Booked on {new Date(booking.createdAt).toLocaleDateString()}
                      </span>

                      {booking.paymentMethod && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-md border border-slate-200">
                          <CreditCard className="w-3 h-3 text-emerald-600" /> {booking.paymentMethod}
                        </span>
                      )}

                      {booking.promoCode && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200">
                          Promo: {booking.promoCode} (-₹{booking.discountAmount})
                        </span>
                      )}
                    </div>

                    <h3 className="text-xl font-extrabold text-slate-900">
                      {show?.movieId?.title || 'Movie Booking'}
                    </h3>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
                      <span className="flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        {show?.theatreId?.name || 'Theatre'} ({show?.theatreId?.city || 'Cinema'})
                      </span>
                      <span className="text-slate-300">•</span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                        {show?.showTime
                          ? new Date(show.showTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
                          : 'Scheduled'}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 font-medium flex flex-wrap items-center gap-2">
                      <span>
                        Seats: <span className="text-slate-900 font-extrabold">{booking.seatIds.join(', ')}</span>
                      </span>
                      <span>•</span>
                      <span>
                        Paid: <span className="text-emerald-700 font-extrabold">₹{booking.totalAmount}</span>
                      </span>
                      {booking.paymentId && (
                        <>
                          <span>•</span>
                          <span className="font-mono text-[11px] text-slate-500">Pay ID: {booking.paymentId}</span>
                        </>
                      )}
                      {isCancelled && booking.refundAmount > 0 && (
                        <>
                          <span>•</span>
                          <span className="text-rose-700 font-bold">Refunded: ₹{booking.refundAmount}</span>
                        </>
                      )}
                    </div>

                    {/* Actions Bar */}
                    {!isCancelled && (
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => openWhatsAppShare(booking, ticket)}
                          className="px-3 py-1.5 bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-600 hover:text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Send on WhatsApp
                        </button>
                        <button
                          onClick={() => handleResendNotifications(booking._id)}
                          disabled={resendingId === booking._id}
                          className="px-3 py-1.5 bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        >
                          <Mail className="w-3.5 h-3.5 text-slate-500" />{' '}
                          {resendingId === booking._id ? 'Sending...' : 'Resend Email Ticket'}
                        </button>
                        {!isUsed && (
                          <button
                            onClick={() => setConfirmCancelBooking(booking)}
                            className="px-3 py-1.5 bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-600 hover:text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Cancel & Refund
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {ticket && !isCancelled && (
                    <Link
                      to={`/ticket/${ticket.ticketId}`}
                      className="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-600/20 self-start md:self-center shrink-0 cursor-pointer"
                    >
                      <QrCode className="w-4 h-4 text-white" /> View QR Pass ({ticket.ticketId}){' '}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* CinePay Payment Transactions Tab */
        <div className="space-y-4">
          {transactions.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 text-slate-500 text-xs">
              No payment gateway transactions found yet.
            </div>
          ) : (
            transactions.map((tx) => (
              <div
                key={tx._id}
                className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    {tx.status === 'CAPTURED' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : tx.status === 'REFUNDED' ? (
                      <RotateCcw className="w-4 h-4 text-amber-600" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-600" />
                    )}
                    <span className="font-extrabold text-slate-900">
                      {tx.showId?.movieId?.title || 'Ticket Payment'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                        tx.status === 'CAPTURED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : tx.status === 'REFUNDED'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {tx.status}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-base font-black text-slate-900">₹{tx.finalAmount}</span>
                    <span className="block text-[10px] text-slate-400">
                      {new Date(tx.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                  <div>
                    <span className="text-slate-400 block">Order ID</span>
                    <span className="font-mono font-bold text-slate-800">{tx.orderId}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Payment ID</span>
                    <span className="font-mono font-bold text-slate-800">{tx.paymentId || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Method</span>
                    <span className="font-bold text-slate-800">
                      {tx.method} {tx.methodDetails?.last4 ? `(•••• ${tx.methodDetails.last4})` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Seats</span>
                    <span className="font-bold text-slate-800">{tx.seatIds?.join(', ')}</span>
                  </div>
                </div>

                {tx.status === 'REFUNDED' && tx.refundId && (
                  <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 font-semibold flex justify-between">
                    <span>Refund ID: <span className="font-mono">{tx.refundId}</span></span>
                    <span>Refunded Amount: ₹{tx.refundAmount}</span>
                  </div>
                )}

                {tx.failureReason && tx.status === 'FAILED' && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-medium">
                    Reason: {tx.failureReason}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Cancel & Instant Refund Confirmation Modal */}
      {confirmCancelBooking && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 space-y-4">
            <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-rose-600" /> Confirm Ticket Cancellation
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Cancelling <strong>{confirmCancelBooking.showId?.movieId?.title}</strong> (Seats:{' '}
              <strong>{confirmCancelBooking.seatIds.join(', ')}</strong>) will immediately revoke your QR pass, release the
              seats, and initiate an instant gateway refund (90% if ≥2 hrs before showtime, 50% otherwise).
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmCancelBooking(null)}
                disabled={refundingId === confirmCancelBooking._id}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Keep Ticket
              </button>
              <button
                onClick={() => handleCancelAndRefund(confirmCancelBooking)}
                disabled={refundingId === confirmCancelBooking._id}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-md cursor-pointer"
              >
                {refundingId === confirmCancelBooking._id ? 'Processing Refund...' : 'Confirm Cancel & Refund'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
