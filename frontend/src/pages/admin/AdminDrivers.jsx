import { useState, useMemo } from 'react';
import { Search, Eye, X, Phone, Mail, Star, MapPin } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import { mockDrivers, DRIVER_STATUSES } from '../../data/mockData';

export default function AdminDrivers() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);

  const filtered = useMemo(() => {
    let data = [...mockDrivers];
    if (search) {
      const s = search.toLowerCase();
      data = data.filter(d => d.name.toLowerCase().includes(s) || d.licenseNumber.toLowerCase().includes(s));
    }
    if (statusFilter) data = data.filter(d => d.status === statusFilter);
    return data;
  }, [search, statusFilter]);

  const columns = [
    { key: 'name', label: 'Driver', sortable: true, render: (v, row) => (
      <div className="flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center text-navy-700 font-semibold text-xs">{v?.charAt(0)}</div>
        <div><p className="font-medium text-gray-800 text-xs">{v}</p><p className="text-[10px] text-gray-400">{row.licenseNumber}</p></div>
      </div>
    )},
    { key: 'phone', label: 'Contact', render: (v) => <span className="text-xs">{v}</span> },
    { key: 'assignedTanker', label: 'Assigned Tanker', render: (v) => v ? <span className="font-mono text-xs text-navy-600">{v}</span> : <span className="text-gray-400 text-xs">None</span> },
    { key: 'location', label: 'Location', render: (_, row) => row.location ? <span className="text-xs truncate max-w-[150px] block">{row.location.address}</span> : <span className="text-gray-400 text-xs">Unknown</span> },
    { key: 'totalDeliveries', label: 'Total Deliveries', sortable: true },
    { key: 'todayDeliveries', label: 'Today', sortable: true },
    { key: 'rating', label: 'Rating', sortable: true, render: (v) => (
      <div className="flex items-center gap-1">
        <Star size={12} className="text-amber-400 fill-amber-400" />
        <span className="text-xs font-medium">{v}</span>
      </div>
    )},
    { key: 'status', label: 'Status', sortable: true, render: (v) => <StatusBadge status={v} /> },
    { key: 'actions', label: '', render: (_, row) => (
      <button onClick={(e) => { e.stopPropagation(); setSelected(row); }} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-navy-600 cursor-pointer">
        <Eye size={16} />
      </button>
    )},
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Driver Management</h1>
          <p className="text-sm text-gray-500">{filtered.length} drivers</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {DRIVER_STATUSES.map(status => {
          const count = mockDrivers.filter(d => d.status === status).length;
          return (
            <button key={status} onClick={() => setStatusFilter(statusFilter === status ? '' : status)} className={`card p-3 text-center cursor-pointer transition-all ${statusFilter === status ? 'ring-2 ring-navy-400' : 'hover:shadow-md'}`}>
              <p className="text-lg font-bold text-gray-900">{count}</p>
              <p className="text-xs text-gray-500 capitalize mt-0.5">{status.replace(/_/g, ' ')}</p>
            </button>
          );
        })}
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200">
            <Search size={16} className="text-gray-400" />
            <input type="text" placeholder="Search by name, license..." value={search} onChange={e => setSearch(e.target.value)} className="bg-transparent text-sm outline-none w-full" />
            {search && <button onClick={() => setSearch('')} className="cursor-pointer"><X size={14} className="text-gray-400" /></button>}
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="form-select w-auto">
            <option value="">All Statuses</option>
            {DRIVER_STATUSES.map(s => <option key={s} value={s}>{s.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</option>)}
          </select>
        </div>
      </div>

      <DataTable columns={columns} data={filtered} onRowClick={setSelected} pageSize={8} />

      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Driver: ${selected?.name}`} size="md">
        {selected && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-navy-100 flex items-center justify-center text-navy-700 font-bold text-xl">{selected.name.charAt(0)}</div>
              <div>
                <h3 className="text-base font-semibold text-gray-900">{selected.name}</h3>
                <p className="text-xs text-gray-500">{selected.experience} experience</p>
                <StatusBadge status={selected.status} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-gray-500 uppercase">Contact</h4>
                <div className="flex items-center gap-2 text-sm text-gray-600"><Phone size={13} />{selected.phone}</div>
                <div className="flex items-center gap-2 text-sm text-gray-600"><Mail size={13} />{selected.email}</div>
              </div>
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-gray-500 uppercase">Details</h4>
                <p className="text-xs text-gray-600">License: <span className="font-mono">{selected.licenseNumber}</span></p>
                <p className="text-xs text-gray-600">Tanker: <span className="font-semibold text-navy-600">{selected.assignedTanker || 'None'}</span></p>
                <p className="text-xs text-gray-600">Joined: {new Date(selected.joinDate).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="card p-3 text-center">
                <p className="text-lg font-bold text-gray-900">{selected.totalDeliveries}</p>
                <p className="text-[10px] text-gray-500">Total Deliveries</p>
              </div>
              <div className="card p-3 text-center">
                <p className="text-lg font-bold text-gray-900">{selected.todayDeliveries}</p>
                <p className="text-[10px] text-gray-500">Today</p>
              </div>
              <div className="card p-3 text-center">
                <div className="flex items-center justify-center gap-1">
                  <Star size={14} className="text-amber-400 fill-amber-400" />
                  <p className="text-lg font-bold text-gray-900">{selected.rating}</p>
                </div>
                <p className="text-[10px] text-gray-500">Rating</p>
              </div>
            </div>
            {selected.location && (
              <div className="flex items-start gap-2 p-3 bg-gray-50 rounded-lg">
                <MapPin size={14} className="text-navy-500 mt-0.5" />
                <div>
                  <p className="text-xs font-medium text-gray-700">Current Location</p>
                  <p className="text-xs text-gray-500">{selected.location.address}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
