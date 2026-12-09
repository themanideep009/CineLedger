import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Film,
  Ticket,
  Banknote,
  QrCode,
  TrendingUp,
  Users,
  PlusCircle,
  Clock,
  X,
  CheckCircle2,
  Calculator,
  ArrowRight,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';

export const TheatreDashboard = () => {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [moviesList, setMoviesList] = useState([]);

  // Modal States
  const [isAddScreenOpen, setIsAddScreenOpen] = useState(false);
  const [isAddShowOpen, setIsAddShowOpen] = useState(false);

  // Screen Form State
  const [screenName, setScreenName] = useState('');
  const [rows, setRows] = useState(8);
  const [cols, setCols] = useState(10);
  const [screenMsg, setScreenMsg] = useState('');

  // Show Form State
  const [selectedMovieId, setSelectedMovieId] = useState('');
  const [selectedScreenId, setSelectedScreenId] = useState('');
  const [showTime, setShowTime] = useState('');
  const [showPrice, setShowPrice] = useState(350);
  const [showMsg, setShowMsg] = useState('');

  // Express POS Tender Calculator & Counter Ticket Issue State
  const [posShowId, setPosShowId] = useState('');
  const [cashTendered, setCashTendered] = useState(1000);
  const [ticketCount, setTicketCount] = useState(2);
  const [posGuestName, setPosGuestName] = useState('Walk-in Counter Guest');
  const [posPaymentMethod, setPosPaymentMethod] = useState('CASH');
  const [issuingPos, setIssuingPos] = useState(false);

  const fetchTheatreStats = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/theatres/admin/my-theatre', {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
      });
      if (!res.ok) throw new Error('Failed to fetch theatre stats');
      const statsData = await res.json();
      setData(statsData);
      if (statsData.shows?.length > 0) {
        setPosShowId((prev) => prev || statsData.shows[0]._id);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchMoviesList = async () => {
    try {
      const res = await fetch('/api/movies');
      if (res.ok) {
        const list = await res.json();
        setMoviesList(list);
        if (list.length > 0) setSelectedMovieId(list[0]._id);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchTheatreStats();
    fetchMoviesList();
  }, [fetchTheatreStats]);

  const handleCreateScreen = async (e) => {
    e.preventDefault();
    setScreenMsg('');
    try {
      const res = await fetch(`/api/theatres/${data.theatre._id}/screens`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({
          name: screenName || `Audi ${data.screens.length + 1}`,
          rows: Number(rows),
          cols: Number(cols),
          vipRows: ['A', 'B'],
        }),
      });

      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || 'Failed to add screen');

      setScreenMsg(`Screen "${resData.name}" created successfully!`);
      setScreenName('');
      setTimeout(() => {
        setIsAddScreenOpen(false);
        setScreenMsg('');
      }, 900);
      fetchTheatreStats();
    } catch (err) {
      setScreenMsg(`Error: ${err.message}`);
    }
  };

  const handleScheduleShow = async (e) => {
    e.preventDefault();
    setShowMsg('');
    try {
      const res = await fetch('/api/shows', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({
          movieId: selectedMovieId,
          screenId: selectedScreenId || data.screens[0]?._id,
          theatreId: data.theatre._id,
          showTime,
          price: Number(showPrice),
        }),
      });

      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || 'Failed to schedule show');

      setShowMsg('Show scheduled successfully!');
      setTimeout(() => {
        setIsAddShowOpen(false);
        setShowMsg('');
      }, 900);
      fetchTheatreStats();
    } catch (err) {
      setShowMsg(`Error: ${err.message}`);
    }
  };

  const handleExpressPosIssue = async () => {
    const targetShow = data?.shows?.find((s) => s._id === posShowId) || data?.shows?.[0];
    if (!targetShow) {
      addToast('No active show available for POS ticketing.', 'error');
      return;
    }

    const numRows = targetShow.screenId?.rows || 8;
    const numCols = targetShow.screenId?.cols || 10;
    const bookedSet = new Set(targetShow.bookedSeats || []);
    const pickedSeats = [];

    for (let r = 0; r < numRows && pickedSeats.length < ticketCount; r++) {
      const rowChar = String.fromCharCode(65 + r);
      for (let c = 1; c <= numCols && pickedSeats.length < ticketCount; c++) {
        const code = `${rowChar}${c}`;
        if (!bookedSet.has(code)) {
          pickedSeats.push(code);
        }
      }
    }

    if (pickedSeats.length < ticketCount) {
      addToast('Not enough available seats left in this show.', 'error');
      return;
    }

    setIssuingPos(true);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({
          showId: targetShow._id,
          seatIds: pickedSeats,
          customerName: posGuestName || 'Walk-in Counter Guest',
          paymentMethod: posPaymentMethod,
          source: 'counter',
        }),
      });

      const resData = await res.json();
      if (!res.ok) throw new Error(resData.message || 'Failed to issue counter ticket');

      addToast({
        title: 'Counter POS Ticket Issued! 🎟️',
        message: `Seats ${pickedSeats.join(', ')} assigned. Ticket ${resData.ticket?.ticketId}`,
        type: 'success',
      });

      if (resData.ticket?.ticketId) {
        navigate(`/ticket/${resData.ticket.ticketId}`);
      } else {
        fetchTheatreStats();
      }
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setIssuingPos(false);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-500 font-semibold">Loading theatre ops metrics...</div>;
  }

  if (!data || !data.theatre) {
    return <div className="text-center py-20 text-slate-500 font-semibold">No theatre assigned to this account.</div>;
  }

  const { theatre, screens, shows, stats } = data;
  const activePosShow = shows.find((s) => s._id === posShowId) || shows[0];
  const unitPrice = activePosShow ? activePosShow.price : 350;
  const totalAmount = unitPrice * ticketCount;
  const changeReturn = Math.max(0, cashTendered - totalAmount);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Theatre Header Banner */}
      <div className="bg-white p-6 md:p-8 rounded-3xl border border-slate-200 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold mb-2">
            <Building2 className="w-3.5 h-3.5 text-emerald-600" /> Theatre Admin Operations
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900">{theatre.name}</h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            {theatre.village ? `${theatre.village}, ` : ''}
            {theatre.city}, {theatre.district}, {theatre.state}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setIsAddScreenOpen(true)}
            className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-emerald-600" /> Add Screen
          </button>

          <button
            onClick={() => {
              if (screens.length > 0 && !selectedScreenId) setSelectedScreenId(screens[0]._id);
              setIsAddShowOpen(true);
            }}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <PlusCircle className="w-4 h-4 text-emerald-400" /> Schedule Show
          </button>

          <Link
            to="/scan-entry"
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-lg shadow-emerald-600/20 flex items-center gap-2 transition-all"
          >
            <QrCode className="w-4 h-4" /> Gate Scan Station
          </Link>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Occupancy Rate</span>
            <Users className="w-4 h-4 text-cyan-600" />
          </div>
          <div className="text-3xl font-black text-slate-900">{stats.occupancyRate}%</div>
          <div className="text-[11px] text-slate-500">{stats.totalTicketsSold} tickets booked overall</div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-emerald-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Theatre Net Revenue</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-black text-emerald-700">₹{stats.totalRevenue.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500">Internal verified revenue only</div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-amber-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Counter Cash/UPI Sales</span>
            <Banknote className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-black text-amber-600">₹{stats.counterRevenue.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500">Walk-in counter desk tickets</div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-indigo-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Online App Sales</span>
            <Ticket className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-3xl font-black text-indigo-700">₹{stats.onlineRevenue.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500">Online customer app bookings</div>
        </div>
      </div>

      {/* Express POS Tender Calculator & Quick Counter Issue Panel */}
      <div className="bg-white p-6 rounded-2xl border border-amber-300 shadow-md space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Calculator className="w-5 h-5 text-amber-600" /> Front-Desk Express POS Counter Kiosk
          </h2>
          <span className="text-xs font-bold text-amber-800 bg-amber-50 px-3 py-1 rounded-full border border-amber-200">
            Walk-in Desk Instant Issue
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
          <div className="md:col-span-2">
            <label className="block text-slate-600 font-bold mb-1">Select Active Show</label>
            <select
              value={posShowId}
              onChange={(e) => setPosShowId(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-bold text-xs"
            >
              {shows.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.movieId?.title} ({new Date(s.showTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}) — ₹{s.price}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-600 font-bold mb-1">Guest Name</label>
            <input
              type="text"
              value={posGuestName}
              onChange={(e) => setPosGuestName(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-semibold text-xs"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-bold mb-1">Seats (1–10)</label>
            <input
              type="number"
              min={1}
              max={10}
              value={ticketCount}
              onChange={(e) => setTicketCount(Math.max(1, Math.min(10, Number(e.target.value))))}
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-bold text-sm"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-bold mb-1">Cash Tendered (₹)</label>
            <input
              type="number"
              step={50}
              value={cashTendered}
              onChange={(e) => setCashTendered(Number(e.target.value))}
              className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-bold text-sm"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-bold mb-1">Payable / Change</label>
            <div className="p-2 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between font-bold">
              <span className="text-amber-700">₹{totalAmount}</span>
              <span className="text-emerald-700 text-[11px]">Chg: ₹{changeReturn}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-4 font-bold text-slate-700">
            <span>Payment Mode:</span>
            {['CASH', 'UPI', 'CARD'].map((m) => (
              <label key={m} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="posPayment"
                  value={m}
                  checked={posPaymentMethod === m}
                  onChange={() => setPosPaymentMethod(m)}
                />
                {m}
              </label>
            ))}
          </div>

          <button
            onClick={handleExpressPosIssue}
            disabled={issuingPos || shows.length === 0}
            className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-extrabold rounded-xl shadow-md flex items-center gap-2 cursor-pointer transition-all"
          >
            <Ticket className="w-4 h-4" />
            {issuingPos ? 'Issuing Counter Ticket...' : `Auto-Assign ${ticketCount} Seat(s) & Issue Ticket (₹${totalAmount})`}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Screens & Scheduled Shows List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Screens */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-600" /> Screen Configuration
            </h2>
            <span className="text-xs font-semibold text-slate-500">{screens.length} Screens active</span>
          </div>

          <div className="space-y-3">
            {screens.map((screen) => (
              <div
                key={screen._id}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between"
              >
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{screen.name}</h3>
                  <div className="text-xs text-slate-500">
                    Grid: {screen.rows} Rows × {screen.cols} Cols ({screen.capacity} Seats)
                  </div>
                </div>
                <span className="text-xs bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-lg border border-emerald-200 font-bold">
                  VIP: {screen.vipRows?.join(', ')}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Shows List */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Film className="w-5 h-5 text-emerald-600" /> Scheduled Shows
            </h2>
            <span className="text-xs font-semibold text-slate-500">{shows.length} shows scheduled</span>
          </div>

          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {shows.map((show) => (
              <div
                key={show._id}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
              >
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{show.movieId?.title}</h3>
                  <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 font-medium">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-emerald-600" />
                      {new Date(show.showTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                    <span>•</span>
                    <span className="font-bold text-slate-700">₹{show.price}</span>
                    <span>•</span>
                    <span>{show.bookedSeats?.length || 0} booked</span>
                  </div>
                </div>

                <Link
                  to={`/seat-map/${show._id}`}
                  className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition-colors shrink-0"
                >
                  Counter Seat Map →
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Add Screen Modal */}
      {isAddScreenOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="relative w-full max-w-md bg-white p-6 rounded-3xl border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">Add New Cinema Screen</h3>
              <button onClick={() => setIsAddScreenOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {screenMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> {screenMsg}
              </div>
            )}

            <form onSubmit={handleCreateScreen} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Screen / Audi Name</label>
                <input
                  type="text"
                  placeholder="Audi 3 (Laser 3D)"
                  value={screenName}
                  onChange={(e) => setScreenName(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Number of Rows</label>
                  <input
                    type="number"
                    min={4}
                    max={12}
                    value={rows}
                    onChange={(e) => setRows(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Seats Per Row</label>
                  <input
                    type="number"
                    min={6}
                    max={16}
                    value={cols}
                    onChange={(e) => setCols(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-100 rounded-xl text-[11px] text-slate-600">
                Calculated Screen Capacity: <span className="font-bold text-slate-900">{rows * cols} Seats</span>
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl transition-all cursor-pointer"
              >
                Create Screen
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Schedule Show Modal */}
      {isAddShowOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="relative w-full max-w-md bg-white p-6 rounded-3xl border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">Schedule New Movie Show</h3>
              <button onClick={() => setIsAddShowOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {showMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> {showMsg}
              </div>
            )}

            <form onSubmit={handleScheduleShow} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Select Movie</label>
                <select
                  value={selectedMovieId}
                  onChange={(e) => setSelectedMovieId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                >
                  {moviesList.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.title} ({m.language})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Select Screen</label>
                <select
                  value={selectedScreenId}
                  onChange={(e) => setSelectedScreenId(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                >
                  {screens.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name} ({s.capacity} Seats)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Show Time</label>
                <input
                  type="datetime-local"
                  value={showTime}
                  onChange={(e) => setShowTime(e.target.value)}
                  required
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Ticket Price (₹)</label>
                <input
                  type="number"
                  value={showPrice}
                  onChange={(e) => setShowPrice(e.target.value)}
                  required
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl transition-all cursor-pointer"
              >
                Confirm Show Schedule
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
