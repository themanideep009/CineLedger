import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  Users,
  RefreshCw,
  FileText,
  UserPlus,
  Building2,
  CheckCircle2,
  Lock,
  Search,
  PlusCircle,
  CreditCard,
  RotateCcw,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';

export const SuperAdminDashboard = () => {
  const { addToast } = useToast();
  const [activeTab, setActiveTab] = useState('audit'); // 'audit', 'payments', 'users', 'create', 'theatre'
  const [logs, setLogs] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [gatewayLedger, setGatewayLedger] = useState({ summary: null, transactions: [] });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [logFilter, setLogFilter] = useState('');

  // Create User Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('pass123');
  const [role, setRole] = useState('PRODUCER');
  const [producerCompany, setProducerCompany] = useState('');
  const [userMsg, setUserMsg] = useState('');

  // Register Theatre Form State
  const [theatreName, setTheatreName] = useState('');
  const [village, setVillage] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('Maharashtra');
  const [assignedAdminId, setAssignedAdminId] = useState('');
  const [theatreMsg, setTheatreMsg] = useState('');

  const fetchAuditLogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/audit-logs', {
        headers: { Authorization: `Bearer ${localStorage.getItem('cineledger_token')}` },
      });
      if (res.ok) {
        const data = await res.json();
        setLogs(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${localStorage.getItem('cineledger_token')}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUsersList(data);
        const theatreAdmins = data.filter((u) => u.role === 'THEATRE_ADMIN');
        if (theatreAdmins.length > 0) setAssignedAdminId(theatreAdmins[0]._id);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  const fetchPaymentLedger = useCallback(async () => {
    try {
      const res = await fetch('/api/payments/ledger', {
        headers: { Authorization: `Bearer ${localStorage.getItem('cineledger_token')}` },
      });
      if (res.ok) {
        const data = await res.json();
        setGatewayLedger(data);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    fetchAuditLogs();
    fetchUsers();
    fetchPaymentLedger();
  }, [fetchAuditLogs, fetchUsers, fetchPaymentLedger]);

  const handleTriggerSync = async () => {
    setSyncing(true);
    setSyncMsg('');
    try {
      const res = await fetch('/api/admin/trigger-aggregation', {
        method: 'POST',
        headers: { Authorization: `Bearer ${localStorage.getItem('cineledger_token')}` },
      });
      const data = await res.json();
      setSyncMsg(data.message);
      await fetchAuditLogs();
    } catch {
      setSyncMsg('Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleAdminRefund = async (bookingId) => {
    try {
      const res = await fetch(`/api/payments/refund/${bookingId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({ fullRefund: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Refund failed');
      addToast(data.message, 'success');
      fetchPaymentLedger();
      fetchAuditLogs();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setUserMsg('');
    try {
      const res = await fetch('/api/auth/create-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({ name, email, password, role, producerCompany }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to create user');

      setUserMsg(`User ${name} created with role ${role}`);
      setName('');
      setEmail('');
      fetchUsers();
      fetchAuditLogs();
    } catch (err) {
      setUserMsg(`Error: ${err.message}`);
    }
  };

  const handleRegisterTheatre = async (e) => {
    e.preventDefault();
    setTheatreMsg('');
    try {
      const res = await fetch('/api/admin/create-theatre', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('cineledger_token')}`,
        },
        body: JSON.stringify({
          name: theatreName,
          village,
          city,
          district,
          state,
          adminId: assignedAdminId,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to register theatre');

      setTheatreMsg(`Theatre "${data.theatre.name}" registered successfully!`);
      setTheatreName('');
      setCity('');
      setDistrict('');
      fetchAuditLogs();
    } catch (err) {
      setTheatreMsg(`Error: ${err.message}`);
    }
  };

  const filteredLogs = logs.filter(
    (l) =>
      l.action.toLowerCase().includes(logFilter.toLowerCase()) ||
      l.actorName.toLowerCase().includes(logFilter.toLowerCase()) ||
      l.actorRole.toLowerCase().includes(logFilter.toLowerCase())
  );

  const theatreAdmins = usersList.filter((u) => u.role === 'THEATRE_ADMIN');

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-8">
      {/* Super Admin Control Banner */}
      <div className="bg-white p-6 md:p-8 rounded-3xl border border-rose-200 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold mb-2">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-600" /> Full System Access Granted
          </div>
          <h1 className="text-3xl font-extrabold text-slate-900">Super Admin Enterprise Hub</h1>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Manage users, register cinema properties, monitor CinePay gateway transactions, and inspect immutable audit logs
          </p>
        </div>

        <button
          onClick={handleTriggerSync}
          disabled={syncing}
          className="px-5 py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-2 transition-all shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing External Adapters...' : 'Trigger Box-Office Aggregation Sync'}
        </button>
      </div>

      {syncMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" /> {syncMsg}
        </div>
      )}

      {/* Tabs Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'audit', label: `Immutable Audit Log (${logs.length})`, icon: <FileText className="w-4 h-4" /> },
          { id: 'payments', label: `CinePay Gateway (${gatewayLedger.transactions?.length || 0})`, icon: <CreditCard className="w-4 h-4" /> },
          { id: 'users', label: `System Accounts (${usersList.length})`, icon: <Users className="w-4 h-4" /> },
          { id: 'create', label: 'Create User Account', icon: <UserPlus className="w-4 h-4" /> },
          { id: 'theatre', label: 'Register Cinema Property', icon: <Building2 className="w-4 h-4" /> },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Audit Log Viewer */}
      {activeTab === 'audit' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Lock className="w-5 h-5 text-rose-600" /> Tamper-Evident Audit Event Feed
            </h2>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Filter logs by action or user..."
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900"
              />
            </div>
          </div>

          {loading ? (
            <div className="text-center py-10 text-slate-500">Loading audit logs...</div>
          ) : (
            <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2">
              {filteredLogs.map((log) => (
                <div
                  key={log._id}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded font-mono border border-emerald-200">
                        {log.action}
                      </span>
                      <span className="text-slate-400">•</span>
                      <span className="text-slate-900 font-bold">{log.actorName}</span>
                      <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-semibold">
                        {log.actorRole}
                      </span>
                    </div>
                    <div className="text-slate-500 text-[11px]">
                      Entity: <span className="text-slate-800 font-mono font-semibold">{log.entityType}</span> ({log.entityId || 'N/A'})
                    </div>
                  </div>

                  <div className="text-slate-500 text-[11px] text-right font-mono">
                    {new Date(log.timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: CinePay Gateway Ledger */}
      {activeTab === 'payments' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-emerald-600" /> CinePay Payment Gateway Ledger
            </h2>
            {gatewayLedger.summary && (
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Captured: ₹{gatewayLedger.summary.capturedTotal.toLocaleString()}
                </span>
                <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  Refunded: ₹{gatewayLedger.summary.refundedTotal.toLocaleString()}
                </span>
                <span className="px-3 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200">
                  Failed: {gatewayLedger.summary.failedCount}
                </span>
              </div>
            )}
          </div>

          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                  <th className="py-3 px-3">Order / Payment ID</th>
                  <th className="py-3 px-3">Customer</th>
                  <th className="py-3 px-3">Show & Seats</th>
                  <th className="py-3 px-3">Method</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(gatewayLedger.transactions || []).map((tx) => (
                  <tr key={tx._id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <div className="font-bold text-slate-900">{tx.orderId}</div>
                      <div className="text-slate-500">{tx.paymentId || 'No Payment ID'}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900">{tx.customerName || tx.userId?.name || 'Guest'}</div>
                      <div className="text-[11px] text-slate-500">{tx.customerEmail || tx.userId?.email}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800">{tx.showId?.movieId?.title || 'Show'}</div>
                      <div className="text-[11px] text-slate-500">{tx.seatIds?.join(', ')}</div>
                    </td>
                    <td className="py-3 px-3 font-bold text-slate-700">{tx.method}</td>
                    <td className="py-3 px-3 font-mono font-extrabold text-slate-900">₹{tx.finalAmount}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          tx.status === 'CAPTURED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : tx.status === 'REFUNDED'
                            ? 'bg-amber-100 text-amber-800'
                            : tx.status === 'FAILED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      {tx.status === 'CAPTURED' && tx.bookingId && (
                        <button
                          onClick={() => handleAdminRefund(tx.bookingId._id || tx.bookingId)}
                          className="px-2.5 py-1 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" /> 100% Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Users Management */}
      {activeTab === 'users' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-rose-600" /> Registered System Accounts
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {usersList.map((u) => (
              <div key={u._id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 text-sm">{u.name}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 text-white">
                    {u.role}
                  </span>
                </div>
                <div className="text-slate-600">{u.email || u.phone}</div>
                {u.producerCompany && (
                  <div className="text-[11px] font-semibold text-amber-700">Company: {u.producerCompany}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Create User Form */}
      {activeTab === 'create' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm max-w-xl mx-auto space-y-6">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-rose-600" /> Create Admin / Producer Account
          </h2>

          {userMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold">
              {userMsg}
            </div>
          )}

          <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-700 font-bold mb-1">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ramesh Sippy"
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ramesh@producer.com"
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">Initial Password</label>
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">Role Assignment</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
              >
                <option value="PRODUCER">PRODUCER (Movie Financials Owner)</option>
                <option value="THEATRE_ADMIN">THEATRE_ADMIN (Theatre Ops & Counter Sales)</option>
              </select>
            </div>

            {role === 'PRODUCER' && (
              <div>
                <label className="block text-slate-700 font-bold mb-1">Production House Name</label>
                <input
                  type="text"
                  value={producerCompany}
                  onChange={(e) => setProducerCompany(e.target.value)}
                  placeholder="Sippy Films Pvt Ltd"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm rounded-xl transition-all shadow-md cursor-pointer"
            >
              Create Account
            </button>
          </form>
        </div>
      )}

      {/* Tab 5: Register Cinema Property Form */}
      {activeTab === 'theatre' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm max-w-xl mx-auto space-y-6">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-rose-600" /> Register Cinema Property
          </h2>

          {theatreMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" /> {theatreMsg}
            </div>
          )}

          <form onSubmit={handleRegisterTheatre} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-700 font-bold mb-1">Theatre Name</label>
              <input
                type="text"
                placeholder="PVR ICON Oberoi Mall"
                value={theatreName}
                onChange={(e) => setTheatreName(e.target.value)}
                required
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Locality / Village</label>
                <input
                  type="text"
                  placeholder="Goregaon East"
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">City</label>
                <input
                  type="text"
                  placeholder="Mumbai"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  required
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 font-bold mb-1">District</label>
                <input
                  type="text"
                  placeholder="Mumbai Suburban"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  required
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">State</label>
                <input
                  type="text"
                  placeholder="Maharashtra"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  required
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">Assign Theatre Admin</label>
              <select
                value={assignedAdminId}
                onChange={(e) => setAssignedAdminId(e.target.value)}
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 text-sm"
              >
                {theatreAdmins.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.name} ({u.email})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm rounded-xl transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" /> Register Theatre & Assign Admin
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
