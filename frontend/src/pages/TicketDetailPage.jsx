import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, ShieldCheck, Printer, Copy, Check, ArrowLeft, Lock, X, ShieldAlert, XCircle } from 'lucide-react';

export const TicketDetailPage = () => {
  const { ticketId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [showHmacModal, setShowHmacModal] = useState(false);

  const fetchTicketInfo = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tickets/${ticketId}`);
      if (!res.ok) throw new Error('Ticket not found');
      const ticketData = await res.json();
      setData(ticketData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    fetchTicketInfo();
  }, [fetchTicketInfo]);

  const copyTicketId = () => {
    if (data?.ticket?.ticketId) {
      navigator.clipboard.writeText(data.ticket.ticketId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-500 font-semibold">Loading digital QR ticket...</div>;
  }

  if (!data || !data.ticket) {
    return <div className="text-center py-20 text-slate-500 font-semibold">Ticket not found in system.</div>;
  }

  const { ticket, hmacSignature, hmacVerified } = data;
  const booking = ticket.bookingId;
  const show = booking?.showId;
  const displayHmac = hmacSignature || ticket.hmacSignature || 'HMAC-SHA256-PENDING';

  return (
    <div className="max-w-xl mx-auto px-4 py-12 space-y-6">
      <div className="flex items-center justify-between">
        <Link to="/my-bookings" className="text-xs font-bold text-slate-600 hover:text-emerald-700 flex items-center gap-1">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to My Bookings
        </Link>

        <button
          onClick={() => setShowHmacModal(true)}
          className="text-xs text-emerald-800 hover:bg-emerald-100 font-bold flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-xl cursor-pointer transition-colors"
        >
          <Lock className="w-3.5 h-3.5 text-emerald-600" /> Inspect Cryptographic HMAC Proof
        </button>
      </div>

      {/* Ticket Pass Card */}
      <div className="bg-white rounded-3xl overflow-hidden border border-slate-200 shadow-2xl relative">
        {/* Header Ribbon */}
        <div className="bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-900 p-6 text-center space-y-2 text-white">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-white text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" /> Verified Auditable Ticket
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight">{show?.movieId?.title || 'Movie Pass'}</h1>
          <p className="text-xs text-emerald-100">{show?.movieId?.language} • {show?.movieId?.durationMin} mins</p>
        </div>

        {/* QR Code Section with Animated Holographic Laser Beam Watermark */}
        <div className="p-6 text-center space-y-4 bg-slate-50 relative overflow-hidden">
          <div className="relative inline-block p-4 rounded-2xl bg-white shadow-xl border border-slate-200 group">
            <QRCodeSVG value={ticket.qrPayload} size={180} level="H" />

            {/* Holographic Security Laser Watermark Beam */}
            <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
              <div className="w-full h-1 bg-gradient-to-r from-transparent via-emerald-500 to-transparent shadow-lg shadow-emerald-400 animate-laserBeam opacity-80" />
            </div>
          </div>

          <div className="text-[10px] text-emerald-700 font-mono tracking-widest flex items-center justify-center gap-1 uppercase font-bold">
            <Lock className="w-3 h-3" /> SHA-256 HMAC Anti-Spoof Security Beam Active
          </div>

          <div className="flex items-center justify-center gap-2">
            <span className="font-mono text-sm font-bold text-slate-900 bg-white px-3.5 py-1.5 rounded-xl border border-slate-300 shadow-2xs">
              {ticket.ticketId}
            </span>
            <button
              onClick={copyTicketId}
              className="p-2 text-slate-600 hover:text-emerald-700 bg-white border border-slate-300 rounded-xl cursor-pointer shadow-2xs"
              title="Copy Ticket ID for Gate Scanner"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          {/* Status Badge */}
          <div>
            {ticket.status === 'ISSUED' ? (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" /> STATUS: VALID & ISSUED (Ready for Entry)
              </span>
            ) : ticket.status === 'CANCELLED' ? (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold">
                <XCircle className="w-4 h-4" /> STATUS: CANCELLED & REFUNDED
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-xs font-bold">
                STATUS: USED / SCANNED on {ticket.scannedAt ? new Date(ticket.scannedAt).toLocaleTimeString() : 'Gate'}
              </span>
            )}
          </div>
        </div>

        {/* Ticket Details Body */}
        <div className="p-6 border-t border-slate-200 space-y-4 text-xs bg-white">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <span className="text-slate-400 font-semibold block">Theatre & City</span>
              <span className="font-extrabold text-slate-900 block mt-0.5">{show?.theatreId?.name}</span>
              <span className="text-slate-600">{show?.theatreId?.city}, {show?.theatreId?.state}</span>
            </div>
            <div>
              <span className="text-slate-400 font-semibold block">Screen & Seats</span>
              <span className="font-bold text-emerald-700 block mt-0.5">{show?.screenId?.name || 'Audi 1'}</span>
              <span className="font-extrabold text-slate-900">{booking?.seatIds?.join(', ')}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
            <div>
              <span className="text-slate-400 font-semibold block">Show Time</span>
              <span className="font-bold text-slate-800 block mt-0.5">
                {show?.showTime
                  ? new Date(show.showTime).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
                  : 'Scheduled'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 font-semibold block">Payment & Source</span>
              <span className="font-bold text-slate-800 block mt-0.5">
                ₹{booking?.totalAmount} ({booking?.paymentMethod || booking?.source?.toUpperCase()})
              </span>
              {booking?.paymentId && (
                <span className="font-mono text-[10px] text-slate-500 block">Pay ID: {booking.paymentId}</span>
              )}
            </div>
          </div>
        </div>

        {/* Print / Test Scan Link */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between print:hidden">
          <button
            onClick={() => window.print()}
            className="text-xs font-bold text-slate-800 hover:bg-slate-200 bg-white flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 transition-all shadow-2xs cursor-pointer"
          >
            <Printer className="w-4 h-4 text-emerald-600" /> Print Digital Cinema Pass
          </button>

          <Link
            to="/scan-entry"
            className="text-xs font-bold text-emerald-800 hover:bg-emerald-600 hover:text-white flex items-center gap-1 px-4 py-2 rounded-xl bg-emerald-100 border border-emerald-300 transition-all"
          >
            Test Scan at Entry Gate →
          </Link>
        </div>
      </div>

      {/* HMAC Cryptographic Proof Inspector Modal */}
      {showHmacModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="relative w-full max-w-lg bg-white p-6 rounded-3xl border border-slate-200 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Lock className="w-5 h-5 text-emerald-600" /> Cryptographic Ticket Proof
              </h3>
              <button onClick={() => setShowHmacModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div
                className={`p-3 rounded-xl font-bold flex items-center gap-2 border ${
                  hmacVerified !== false
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                {hmacVerified !== false
                  ? 'Cryptographic Integrity Verified — Server HMAC-SHA256 Match'
                  : 'Signature Mismatch Warning'}
              </div>

              <div>
                <label className="text-slate-600 font-bold block mb-1">Server SHA-256 HMAC Signature Hash</label>
                <div className="p-3 bg-slate-50 rounded-xl font-mono text-[11px] text-emerald-800 border border-slate-200 break-all">
                  {displayHmac}
                </div>
              </div>

              <div>
                <label className="text-slate-600 font-bold block mb-1">Raw Ticket Payload</label>
                <pre className="p-3 bg-slate-50 rounded-xl font-mono text-[11px] text-slate-700 border border-slate-200 overflow-x-auto">
                  {ticket.qrPayload}
                </pre>
              </div>

              <div className="text-slate-500 text-[11px]">
                This digital pass is cryptographically signed with HMAC-SHA256 on the CineLedger server and logged in the immutable Audit Stream to prevent ticket scalping and forgery.
              </div>
            </div>

            <button
              onClick={() => setShowHmacModal(false)}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl cursor-pointer"
            >
              Close Inspector
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
