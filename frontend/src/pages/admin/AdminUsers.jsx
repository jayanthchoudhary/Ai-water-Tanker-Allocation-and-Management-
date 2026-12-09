import { useState, useEffect, useCallback } from 'react';
import { Search, X, Shield, RefreshCw } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import LoadingState from '../../components/common/LoadingState';
import authApi from '../../services/authApi';

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authApi.listUsers();
      setUsers(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filtered = users.filter(u => {
    if (search) {
      const s = search.toLowerCase();
      if (!(u.name || '').toLowerCase().includes(s) && !(u.email || '').toLowerCase().includes(s)) return false;
    }
    if (roleFilter && u.role !== roleFilter) return false;
    return true;
  });

  const columns = [
    { key: 'name', label: 'User', sortable: true, render: (v, row) => (
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center text-navy-700 font-semibold text-xs">{(v || 'U').charAt(0).toUpperCase()}</div>
        <div><p className="font-medium text-gray-800 text-xs">{v}</p><p className="text-[10px] text-gray-400">{row.email}</p></div>
      </div>
    )},
    { key: 'role', label: 'Role', sortable: true, render: (v) => (
      <span className={`badge ${v === 'admin' ? 'bg-purple-50 text-purple-700 border border-purple-200' : v === 'operator' ? 'bg-amber-50 text-amber-700 border border-amber-200' : v === 'driver' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-green-50 text-green-700 border border-green-200'}`}>
        {v === 'admin' && <Shield size={10} className="mr-1" />}
        {(v || '').charAt(0).toUpperCase() + (v || '').slice(1)}
      </span>
    )},
    { key: 'phone', label: 'Phone', render: (v) => v || '—' },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} /> },
    { key: 'created_at', label: 'Created', sortable: true, render: (v) => v ? new Date(v).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">User Management</h1>
          <p className="text-sm text-gray-500">{filtered.length} registered account(s) in database</p>
        </div>
        <button type="button" onClick={fetchUsers} disabled={loading} className="btn btn-secondary btn-sm cursor-pointer">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200">
            <Search size={16} className="text-gray-400" />
            <input type="text" placeholder="Search users..." value={search} onChange={e => setSearch(e.target.value)} className="bg-transparent text-sm outline-none w-full" />
            {search && <button onClick={() => setSearch('')} className="cursor-pointer"><X size={14} className="text-gray-400" /></button>}
          </div>
          <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} className="form-select w-auto">
            <option value="">All Roles</option>
            <option value="admin">Admin</option>
            <option value="operator">Operator</option>
            <option value="customer">Customer</option>
            <option value="driver">Driver</option>
          </select>
        </div>
      </div>
      {loading ? <LoadingState message="Loading registered users..." /> : <DataTable columns={columns} data={filtered} pageSize={10} />}
    </div>
  );
}
