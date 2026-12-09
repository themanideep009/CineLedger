import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { DisputeResolutionDrawer } from '../components/DisputeResolutionDrawer';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  ShieldCheck,
  Film,
  MapPin,
  Filter,
  PlusCircle,
  Printer,
  X,
  CheckCircle2,
  AlertTriangle,
  FileCheck,
  Radio,
  Eye,
  Tv,
  Users,
  Calendar,
  Layers,
  CreditCard,
} from 'lucide-react';

export const CollectionsDashboard = () => {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [breakdown, setBreakdown] = useState({ byCity: [], byState: [] });
  const [settlement, setSettlement] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [gatewayLedger, setGatewayLedger] = useState({ summary: null, transactions: [] });
  const [allMoviesCatalog, setAllMoviesCatalog] = useState([]);

  // Show Performance Collections State
  const [showsData, setShowsData] = useState([]);
  const [showsSummary, setShowsSummary] = useState(null);
  const [selectedMovie, setSelectedMovie] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [loading, setLoading] = useState(true);

  // Modals & Drawers
  const [isPublishOpen, setIsPublishOpen] = useState(false);
  const [isDisputeDrawerOpen, setIsDisputeDrawerOpen] = useState(false);

  // Publish Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState('Hindi');
  const [durationMin, setDurationMin] = useState(150);
  const [genre, setGenre] = useState('Action / Thriller');
  const [posterUrl, setPosterUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [publishMsg, setPublishMsg] = useState('');

  const fetchCollectionsData = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('cineledger_token');
      const headers = { Authorization: `Bearer ${token}` };

      const showParams = new URLSearchParams();
      if (selectedMovie) showParams.append('movieId', selectedMovie);
      if (selectedCity) showParams.append('city', selectedCity);
      const showUrl = showParams.toString() ? `/api/collections/shows?${showParams.toString()}` : '/api/collections/shows';

      const [summaryRes, breakdownRes, settlementRes, showsRes, ledgerRes, auditRes] = await Promise.all([
        fetch('/api/collections/summary', { headers }),
        fetch('/api/collections/breakdown', { headers }),
        fetch('/api/collections/settlement', { headers }),
        fetch(showUrl, { headers }),
        fetch('/api/payments/ledger', { headers }),
        fetch('/api/admin/audit-logs', { headers }),
      ]);

      if (summaryRes.ok) {
        const data = await summaryRes.json();
        setSummary(data.summary);
      }
      if (breakdownRes.ok) {
        const data = await breakdownRes.json();
        setBreakdown(data);
      }
      if (settlementRes.ok) {
        const data = await settlementRes.json();
        setSettlement(data);
      }
      if (showsRes.ok) {
        const data = await showsRes.json();
        const showsList = data.shows || [];
        setShowsData(showsList);
        setShowsSummary(data.summary || null);
        // Preserve full movie dropdown list when unfiltered
        if (!selectedMovie && !selectedCity) {
          const unique = Array.from(new Map(showsList.map((s) => [s.movie?._id, s.movie?.title])).entries()).filter(
            ([id, t]) => id && t
          );
          setAllMoviesCatalog(unique);
        }
      }
      if (ledgerRes.ok) {
        const lData = await ledgerRes.json();
        setGatewayLedger(lData);
      }
      if (auditRes.ok) {
        const data = await auditRes.json();
        setAuditLogs(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [selectedMovie, selectedCity]);

  useEffect(() => {
    fetchCollectionsData();
  }, [fetchCollectionsData]);

  const handlePublishMovie = async (e) => {
    e.preventDefault();
    setPublishMsg('');
    try {
      const res = await fetch('/api/movies', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({
          title,
          description,
          language,
          durationMin: Number(durationMin),
          genre,
          posterUrl: posterUrl || '/posters/kalki.jpg',
          bannerUrl: bannerUrl || '/banners/kalki.jpg',
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to publish movie');

      setPublishMsg(`Movie "${data.title}" published successfully!`);
      setTitle('');
      setDescription('');
      setTimeout(() => {
        setIsPublishOpen(false);
        setPublishMsg('');
        fetchCollectionsData();
      }, 900);
    } catch (err) {
      setPublishMsg(`Error: ${err.message}`);
    }
  };

  if (loading && !showsSummary) {
    return <div className="text-center py-20 text-slate-500 font-semibold">Loading CineLedger Box-Office Collections Intelligence...</div>;
  }

  const pieData = [
    { name: 'Internal Verified', value: summary?.internalRevenue || 0, color: '#059669' },
    { name: 'External Partner (BookMyShow)', value: summary?.externalRevenue || 0, color: '#f59e0b' },
  ];

  const financials = settlement?.financials || {};
  const auditStatus = settlement?.auditStatus || {};

  const availableCities = Array.from(new Set(breakdown.byCity.map((item) => item.city)));
  const availableMovies =
    allMoviesCatalog.length > 0
      ? allMoviesCatalog
      : Array.from(new Map(showsData.map((s) => [s.movie?._id, s.movie?.title])).entries()).filter(([id, t]) => id && t);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Header Banner */}
      <div className="bg-white p-6 md:p-8 rounded-3xl border border-amber-200 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600" /> CineLedger Gated Box-Office Intelligence
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900">
            {user?.role === 'PRODUCER' ? (user?.producerCompany || 'Producer Collections Portal') : 'Super Admin Movie Collections Hub'}
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Real-time show analytics, seat occupancy metrics, CinePay settlements, and transparent net revenue breakdown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {['PRODUCER', 'SUPER_ADMIN'].includes(user?.role) && (
            <button
              onClick={() => setIsPublishOpen(true)}
              className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" /> Publish New Movie
            </button>
          )}

          <button
            onClick={() => window.print()}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4 text-amber-400" /> Export Settlement Statement
          </button>
        </div>
      </div>

      {/* Live Ticker Bar */}
      <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-2xl flex items-center justify-between gap-4 text-xs text-emerald-300 overflow-hidden shadow-md">
        <span className="flex items-center gap-2 shrink-0 font-bold">
          <Radio className="w-4 h-4 text-emerald-400 animate-pulse" /> Live Collection Feed:
        </span>
        <div className="text-slate-200 font-mono text-[11px] truncate">
          Multi-Screen Telemetry Active • {showsSummary?.totalShows || 0} Running Shows Across {showsSummary?.cityCount || 0} Hub Cities • Avg Occupancy: {showsSummary?.avgOccupancy || 0}% • HMAC Gate Verification Active
        </div>
      </div>

      {/* Audit Alert Banner */}
      {auditStatus.status === 'VARIANCE_FLAGGED' ? (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-amber-900 text-xs shadow-sm">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <div className="font-extrabold text-sm text-amber-900">Discrepancy Variance Flagged</div>
              <div>{auditStatus.message}</div>
            </div>
          </div>

          <button
            onClick={() => setIsDisputeDrawerOpen(true)}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
          >
            <Eye className="w-4 h-4" /> Inspect Audit Proof & Dispute
          </button>
        </div>
      ) : (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-900 text-xs shadow-sm">
          <FileCheck className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <div className="font-extrabold text-sm text-emerald-900">Audited & Verified Settlement</div>
            <div>{auditStatus.message}</div>
          </div>
        </div>
      )}

      {/* Primary Financial & Show Telemetry KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-amber-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Gross Box Office</span>
            <TrendingUp className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-3xl font-black gradient-gold">
            ₹{summary?.totalRevenue?.toLocaleString() || '0'}
          </div>
          <div className="text-[11px] text-slate-500">
            {summary?.totalTicketsSold?.toLocaleString() || '0'} tickets sold across all shows
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-cyan-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span className="flex items-center gap-1">
              <Tv className="w-3.5 h-3.5 text-cyan-600" /> Running Shows Count
            </span>
          </div>
          <div className="text-3xl font-black text-cyan-700">
            {showsSummary?.totalShows || 0} Shows
          </div>
          <div className="text-[11px] text-slate-500">
            Across {showsSummary?.cityCount || 0} cities & multi-screen auditoriums
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-indigo-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-indigo-600" /> Booked Seats & Occupancy
            </span>
          </div>
          <div className="text-3xl font-black text-indigo-700">
            {showsSummary?.avgOccupancy || 0}%
          </div>
          <div className="text-[11px] text-slate-500">
            {showsSummary?.totalSeatsBooked || 0} / {showsSummary?.totalCapacity || 0} seats reserved
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-emerald-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Net Producer Share (55%)</span>
            <Filter className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-3xl font-black text-emerald-700">
            ₹{financials.producerShare?.toLocaleString() || '0'}
          </div>
          <div className="text-[11px] text-slate-500">After 18% GST tax settlement pool</div>
        </div>
      </div>

      {/* Show Performance & Location Collections Section */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <Film className="w-5 h-5 text-amber-600" /> Show Collections & Location Breakdown
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Detailed tracking of running showtimes, screen locations, booked seats, and revenue.
            </p>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-300 text-xs">
              <Film className="w-3.5 h-3.5 text-amber-600" />
              <select
                value={selectedMovie}
                onChange={(e) => setSelectedMovie(e.target.value)}
                className="bg-transparent text-slate-900 font-bold outline-none text-xs"
              >
                <option value="">All Movies</option>
                {availableMovies.map(([id, t]) => (
                  <option key={id} value={id}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-300 text-xs">
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              <select
                value={selectedCity}
                onChange={(e) => setSelectedCity(e.target.value)}
                className="bg-transparent text-slate-900 font-bold outline-none text-xs"
              >
                <option value="">All Cities</option>
                {availableCities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Shows Table / Grid */}
        {showsData.length === 0 ? (
          <div className="text-center py-12 text-slate-500 text-xs space-y-2">
            <Layers className="w-8 h-8 text-slate-400 mx-auto" />
            <div>No running shows matching the selected location filters.</div>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider font-bold text-[10px]">
                  <th className="py-3 px-4">Movie Title</th>
                  <th className="py-3 px-4">Location (City & Theatre)</th>
                  <th className="py-3 px-4">Screen / Hall</th>
                  <th className="py-3 px-4">Showtime</th>
                  <th className="py-3 px-4">Price / Seat</th>
                  <th className="py-3 px-4">Booked / Capacity</th>
                  <th className="py-3 px-4">Occupancy</th>
                  <th className="py-3 px-4 text-right">Show Collections</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {showsData.map((show) => (
                  <tr key={show._id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-bold text-slate-900 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      {show.movie?.title}
                    </td>

                    <td className="py-3 px-4 text-slate-700">
                      <div className="font-bold text-emerald-700">{show.theatre?.city}</div>
                      <div className="text-[11px] text-slate-500">{show.theatre?.name}</div>
                    </td>

                    <td className="py-3 px-4">
                      <span className="px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold text-[11px]">
                        {show.screen?.name}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-slate-700">
                      <div className="flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-amber-600" />
                        {new Date(show.showTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </td>

                    <td className="py-3 px-4 font-mono text-slate-700 font-bold">₹{show.price}</td>

                    <td className="py-3 px-4 text-slate-800 font-semibold">
                      {show.bookedSeatsCount} / {show.totalCapacity} seats
                    </td>

                    <td className="py-3 px-4">
                      <div className="w-28 space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-600 font-mono font-bold">{show.occupancyRate}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              show.occupancyRate > 50 ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${Math.min(100, show.occupancyRate)}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-right font-extrabold text-emerald-700 text-sm font-mono">
                      ₹{show.revenue.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Financial Settlement Split Breakdown Panel */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-amber-600" /> Net Financial Settlement Breakdown
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
            <span className="text-slate-500 font-semibold">Total Gross Collection</span>
            <div className="text-lg font-black text-slate-900">₹{financials.grossRevenue?.toLocaleString() || '0'}</div>
          </div>
          <div className="p-4 bg-rose-50 rounded-xl border border-rose-200 space-y-1">
            <span className="text-rose-700 font-semibold">18% GST Tax Deduction</span>
            <div className="text-lg font-black text-rose-700">- ₹{financials.gstAmount?.toLocaleString() || '0'}</div>
          </div>
          <div className="p-4 bg-cyan-50 rounded-xl border border-cyan-200 space-y-1">
            <span className="text-cyan-800 font-semibold">Net Distributable Pool</span>
            <div className="text-lg font-black text-cyan-800">₹{financials.netRevenue?.toLocaleString() || '0'}</div>
          </div>
          <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-1">
            <span className="text-amber-800 font-semibold">Exhibitor Theatre Share (45%)</span>
            <div className="text-lg font-black text-amber-700">₹{financials.theatreShare?.toLocaleString() || '0'}</div>
          </div>
        </div>
      </div>

      {/* CinePay Gateway Settlement Ledger */}
      {gatewayLedger?.summary && (
        <div className="bg-white p-6 rounded-2xl border border-emerald-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-600" /> CinePay Gateway Transaction Ledger
            </h2>
            <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
              {gatewayLedger.summary.capturedCount} Captured • {gatewayLedger.summary.refundedCount} Refunded • {gatewayLedger.summary.failedCount} Failed
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
              <span className="text-emerald-800 block font-semibold">Captured Gateway Volume</span>
              <span className="text-lg font-black text-emerald-900">₹{gatewayLedger.summary.capturedTotal.toLocaleString()}</span>
            </div>
            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
              <span className="text-amber-800 block font-semibold">Refunds Issued</span>
              <span className="text-lg font-black text-amber-900">₹{gatewayLedger.summary.refundedTotal.toLocaleString()}</span>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-slate-600 block font-semibold">Convenience Fee + GST</span>
              <span className="text-lg font-black text-slate-900">
                ₹{(gatewayLedger.summary.totalConvenienceFee + gatewayLedger.summary.totalGst).toLocaleString()}
              </span>
            </div>
            <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-200">
              <span className="text-indigo-800 block font-semibold">Promo Discounts</span>
              <span className="text-lg font-black text-indigo-900">₹{gatewayLedger.summary.totalDiscounts.toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}

      {/* Recharts Analytics Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <MapPin className="w-5 h-5 text-emerald-600" /> City-wise Collection Breakdown (Top Markets)
          </h2>

          <div className="h-72 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={breakdown.byCity.slice(0, 8)}>
                <XAxis dataKey="city" stroke="#475569" fontSize={11} />
                <YAxis stroke="#475569" fontSize={11} tickFormatter={(v) => `₹${v / 1000}k`} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1', borderRadius: '0.75rem', color: '#0f172a' }}
                  formatter={(val) => [`₹${val.toLocaleString()}`, 'Revenue']}
                />
                <Bar dataKey="revenue" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4 flex flex-col justify-between">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-600" /> Verified vs Estimated Split
          </h2>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderColor: '#cbd5e1', borderRadius: '0.75rem', color: '#0f172a' }}
                  formatter={(val) => `₹${val.toLocaleString()}`}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2 text-xs border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-semibold text-slate-700">
                <span className="w-3 h-3 rounded-full bg-emerald-600" /> Internal (Verified)
              </span>
              <span className="font-extrabold text-slate-900">₹{summary?.internalRevenue?.toLocaleString() || '0'}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-semibold text-slate-700">
                <span className="w-3 h-3 rounded-full bg-amber-500" /> External Partner (BookMyShow)
              </span>
              <span className="font-extrabold text-slate-900">₹{summary?.externalRevenue?.toLocaleString() || '0'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Publish Movie Modal */}
      {isPublishOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="relative w-full max-w-lg bg-white p-6 rounded-3xl border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <Film className="w-5 h-5 text-amber-600" /> Publish New Movie Title
              </h3>
              <button onClick={() => setIsPublishOpen(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {publishMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> {publishMsg}
              </div>
            )}

            <form onSubmit={handlePublishMovie} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Movie Title</label>
                <input
                  type="text"
                  placeholder="Dhoom 4: Reborn"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                  >
                    <option value="Hindi">Hindi</option>
                    <option value="Telugu">Telugu</option>
                    <option value="Tamil">Tamil</option>
                    <option value="Kannada">Kannada</option>
                    <option value="English">English</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Duration (Minutes)</label>
                  <input
                    type="number"
                    value={durationMin}
                    onChange={(e) => setDurationMin(e.target.value)}
                    required
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Genre</label>
                <input
                  type="text"
                  placeholder="Action / Thriller"
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  required
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Synopsis / Description</label>
                <textarea
                  rows={2}
                  placeholder="High-octane action spectacle..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Poster Image URL (Optional)</label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={posterUrl}
                    onChange={(e) => setPosterUrl(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Banner Image URL (Optional)</label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={bannerUrl}
                    onChange={(e) => setBannerUrl(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm rounded-xl transition-all shadow-md cursor-pointer"
              >
                Publish Movie Title
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Dispute Proof Inspector Drawer */}
      <DisputeResolutionDrawer
        isOpen={isDisputeDrawerOpen}
        onClose={() => setIsDisputeDrawerOpen(false)}
        settlement={settlement}
        auditLogs={auditLogs}
      />
    </div>
  );
};
