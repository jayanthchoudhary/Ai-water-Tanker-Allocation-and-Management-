import { useState, useMemo, useEffect, useCallback } from 'react';
import { Search, Eye, X, Phone, Mail, Star, RefreshCw, UserCheck } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import { DRIVER_STATUSES } from '../../data/mockData';
import driverApi from '../../services/driverApi';

export default function AdminDrivers() {
  const [drivers, setDrivers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);

  const fetchDrivers = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await driverApi.getAll();
      const raw = res?.data?.drivers || (Array.isArray(res?.data) ? res.data : []);
      const mapped = raw.map(d => ({
        id: d.id,
        name: d.name || `Driver #${d.id}`,
        email: d.email || '—',
        phone: d.phone || '—',
        licenseNumber: d.license_number || '—',
        status: d.availability_status || 'available',
        isOnline: Boolean(d.is_online),
        assignedTanker: d.assigned_tanker || null,
        totalDeliveries: d.total_deliveries ?? 0,
        todayDeliveries: 0,
        rating: d.rating ? Number(d.rating).toFixed(1) : '5.0',
        experience: `${d.experience_years || 1} yrs`,
        zone: d.zone || 'Unassigned',
        operatorName: d.operator_name || null,
      }));
      setDrivers(mapped);
    } catch (err) {
      console.warn('[AdminDrivers] Error fetching drivers:', err);
      if (!silent) setDrivers([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDrivers(false);
    const id = setInterval(() => fetchDrivers(true), 5000);
    return () => clearInterval(id);
  }, [fetchDrivers]);

  const filtered = useMemo(() => {
    let data = [...drivers];
    if (search) {
      const s = search.toLowerCase();
      data = data.filter(d => d.name.toLowerCase().includes(s) || d.licenseNumber.toLowerCase().includes(s));
    }
    if (statusFilter) {
      data = data.filter(d => d.status === statusFilter);
    }
    return data;
  }, [drivers, search, statusFilter]);

  const columns = [
    {
      key: 'name',
      label: 'Driver',
      sortable: true,
      render: (v, row) => (
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center text-navy-700 font-semibold text-xs">
            {v?.charAt(0)}
          </div>
          <div>
            <p className="font-semibold text-gray-800 text-xs">{v}</p>
            <p className="text-[10px] text-gray-400 font-mono">{row.licenseNumber}</p>
          </div>
        </div>
      ),
    },
    { key: 'phone', label: 'Contact', render: (v) => <span className="text-xs">{v}</span> },
    {
      key: 'zone',
      label: 'Operating Hub',
      sortable: true,
      render: (v) => (
        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
          📍 {v || 'Bangalore'}
        </span>
      ),
    },
    {
      key: 'assignedTanker',
      label: 'Assigned Tanker',
      render: (v) => (v ? <span className="font-mono text-xs text-navy-700 font-semibold">{v}</span> : <span className="text-gray-400 text-xs">Unassigned</span>),
    },
    { key: 'totalDeliveries', label: 'Total Deliveries', sortable: true },
    {
      key: 'rating',
      label: 'Rating',
      sortable: true,
      render: (v) => (
        <div className="flex items-center gap-1">
          <Star size={12} className="text-amber-400 fill-amber-400" />
          <span className="text-xs font-semibold">{v}</span>
        </div>
      ),
    },
    {
      key: 'isOnline',
      label: 'Presence',
      sortable: true,
      render: (v) => (
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
          v ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-slate-200 text-slate-700'
        }`}>
          ● {v ? 'Online' : 'Offline'}
        </span>
      ),
    },
    { key: 'status', label: 'Duty Status', render: (v, row) => <StatusBadge status={row.isOnline ? v : 'offline'} /> },
    {
      key: 'actions',
      label: '',
      render: (_, row) => (
        <button
          onClick={(e) => {
            e.stopPropagation();
            setSelected(row);
          }}
          className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-navy-600 cursor-pointer"
        >
          <Eye size={16} />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Driver Management</h1>
          <p className="text-sm text-gray-500">{filtered.length} commercial drivers registered in fleet</p>
        </div>
        <button
          onClick={() => fetchDrivers(false)}
          disabled={loading}
          className="btn btn-secondary btn-sm self-start sm:self-auto flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200">
            <Search size={16} className="text-gray-400" />
            <input
              type="text"
              placeholder="Search by name, license..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-transparent text-sm outline-none w-full"
            />
            {search && (
              <button onClick={() => setSearch('')} className="cursor-pointer">
                <X size={14} className="text-gray-400" />
              </button>
            )}
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="form-select w-auto text-xs">
            <option value="">All Statuses</option>
            {DRIVER_STATUSES.map(s => (
              <option key={s} value={s}>{s.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</option>
            ))}
          </select>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        onRowClick={setSelected}
        pageSize={8}
        emptyMessage={
          <div className="py-8 text-center text-gray-500">
            <UserCheck size={28} className="mx-auto text-gray-400 mb-2" />
            <p className="font-medium">No drivers registered yet</p>
            <p className="text-xs text-gray-400 mt-0.5">Commercial drivers who register via Create Account will appear here.</p>
          </div>
        }
      />

      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Driver: ${selected?.name}`} size="md">
        {selected && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-navy-100 flex items-center justify-center text-navy-700 font-bold text-xl">
                {selected.name?.charAt(0)}
              </div>
              <div>
                <h3 className="text-base font-semibold text-gray-900">{selected.name}</h3>
                <p className="text-xs text-gray-500">{selected.experience} commercial experience</p>
                <div className="mt-1"><StatusBadge status={selected.status} /></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-gray-500 uppercase">Contact</h4>
                <div className="flex items-center gap-2 text-xs text-gray-600"><Phone size={13} />{selected.phone}</div>
                <div className="flex items-center gap-2 text-xs text-gray-600"><Mail size={13} />{selected.email}</div>
              </div>
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-gray-500 uppercase">Fleet Assignment</h4>
                <p className="text-xs text-gray-600">License: <span className="font-mono font-semibold">{selected.licenseNumber}</span></p>
                <p className="text-xs text-gray-600">Assigned Tanker: <span className="font-semibold text-navy-700">{selected.assignedTanker || 'Unassigned'}</span></p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="card p-3 text-center">
                <p className="text-lg font-bold text-gray-900">{selected.totalDeliveries}</p>
                <p className="text-[10px] text-gray-500">Total Deliveries</p>
              </div>
              <div className="card p-3 text-center">
                <div className="flex items-center justify-center gap-1">
                  <Star size={14} className="text-amber-400 fill-amber-400" />
                  <p className="text-lg font-bold text-gray-900">{selected.rating}</p>
                </div>
                <p className="text-[10px] text-gray-500">Fleet Rating</p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
