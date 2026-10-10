import { useState, useMemo } from 'react';
import { Search, Plus, Eye, X, Fuel, Wrench } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import { mockTankers, TANKER_STATUSES } from '../../data/mockData';
import { useToast } from '../../context/ToastContext';

export default function AdminTankers() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const { success } = useToast();

  const filtered = useMemo(() => {
    let data = [...mockTankers];
    if (search) {
      const s = search.toLowerCase();
      data = data.filter(t => t.id.toLowerCase().includes(s) || t.vehicleNumber.toLowerCase().includes(s) || t.driverName?.toLowerCase().includes(s));
    }
    if (statusFilter) data = data.filter(t => t.status === statusFilter);
    return data;
  }, [search, statusFilter]);

  const columns = [
    { key: 'id', label: 'Tanker ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'vehicleNumber', label: 'Vehicle No.', sortable: true, render: (v) => <span className="font-mono text-xs">{v}</span> },
    { key: 'capacity', label: 'Capacity', sortable: true, render: (v) => `${(v / 1000).toFixed(0)}K L` },
    { key: 'model', label: 'Model' },
    { key: 'driverName', label: 'Driver', render: (v) => v || <span className="text-gray-400 text-xs">Unassigned</span> },
    { key: 'location', label: 'Location', render: (_, row) => <span className="text-xs truncate max-w-[160px] block">{row.location?.address}</span> },
    {
      key: 'utilization', label: 'Utilization', sortable: true, render: (v) => (
        <div className="flex items-center gap-2">
          <div className="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
            <div className={`h-full rounded-full ${v > 80 ? 'bg-green-500' : v > 50 ? 'bg-amber-500' : 'bg-red-400'}`} style={{ width: `${v}%` }} />
          </div>
          <span className="text-xs text-gray-600">{v}%</span>
        </div>
      ),
    },
    { key: 'fuelLevel', label: 'Fuel', render: (v) => (
      <div className="flex items-center gap-1">
        <Fuel size={12} className={v > 50 ? 'text-green-500' : v > 25 ? 'text-amber-500' : 'text-red-500'} />
        <span className="text-xs">{v}%</span>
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
          <h1 className="text-xl font-bold text-gray-900">Fleet Management</h1>
          <p className="text-sm text-gray-500">{filtered.length} tankers in fleet</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="btn btn-primary">
          <Plus size={16} /> Add Tanker
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {TANKER_STATUSES.map(status => {
          const count = mockTankers.filter(t => t.status === status).length;
          return (
            <button key={status} onClick={() => setStatusFilter(statusFilter === status ? '' : status)} className={`card p-3 text-center cursor-pointer transition-all ${statusFilter === status ? 'ring-2 ring-navy-400' : 'hover:shadow-md'}`}>
              <p className="text-lg font-bold text-gray-900">{count}</p>
              <p className="text-xs text-gray-500 capitalize mt-0.5">{status.replace(/_/g, ' ')}</p>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200">
            <Search size={16} className="text-gray-400" />
            <input type="text" placeholder="Search by ID, vehicle, driver..." value={search} onChange={e => setSearch(e.target.value)} className="bg-transparent text-sm outline-none w-full" />
            {search && <button onClick={() => setSearch('')} className="cursor-pointer"><X size={14} className="text-gray-400" /></button>}
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="form-select w-auto min-w-[140px]">
            <option value="">All Statuses</option>
            {TANKER_STATUSES.map(s => <option key={s} value={s}>{s.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</option>)}
          </select>
        </div>
      </div>

      <DataTable columns={columns} data={filtered} onRowClick={setSelected} pageSize={8} />

      {/* Detail Modal */}
      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Tanker ${selected?.id}`} size="lg">
        {selected && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <Section title="Vehicle Details">
                <InfoRow label="Vehicle Number" value={selected.vehicleNumber} />
                <InfoRow label="Model" value={`${selected.model} (${selected.year})`} />
                <InfoRow label="Capacity" value={`${selected.capacity.toLocaleString()} Liters`} />
                <InfoRow label="Mileage" value={`${selected.mileage.toLocaleString()} km`} />
                <InfoRow label="Status" value={<StatusBadge status={selected.status} />} />
              </Section>
              <Section title="Assignment">
                <InfoRow label="Driver" value={selected.driverName || 'Unassigned'} />
                <InfoRow label="Current Load" value={`${selected.currentLoad.toLocaleString()} L`} />
                <InfoRow label="Location" value={selected.location.address} />
              </Section>
            </div>
            <div className="space-y-4">
              <Section title="Performance">
                <InfoRow label="Utilization" value={
                  <div className="flex items-center gap-2">
                    <div className="w-20 h-2 bg-gray-200 rounded-full overflow-hidden">
                      <div className="h-full bg-navy-600 rounded-full" style={{ width: `${selected.utilization}%` }} />
                    </div>
                    <span>{selected.utilization}%</span>
                  </div>
                } />
                <InfoRow label="Fuel Level" value={`${selected.fuelLevel}%`} />
              </Section>
              <Section title="Maintenance">
                <InfoRow label="Last Service" value={new Date(selected.lastMaintenance).toLocaleDateString('en-IN', { dateStyle: 'medium' })} />
                <InfoRow label="Next Service" value={new Date(selected.nextMaintenance).toLocaleDateString('en-IN', { dateStyle: 'medium' })} />
              </Section>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Tanker Modal */}
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="Add New Tanker" size="lg" footer={
        <>
          <button onClick={() => setShowAdd(false)} className="btn btn-secondary">Cancel</button>
          <button onClick={() => { setShowAdd(false); success('Tanker added successfully!'); }} className="btn btn-primary">Add Tanker</button>
        </>
      }>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div><label className="form-label">Vehicle Number</label><input className="form-input" placeholder="e.g., HR-06-AB-1234" /></div>
          <div><label className="form-label">Model</label><input className="form-input" placeholder="e.g., Tata 1612" /></div>
          <div><label className="form-label">Year</label><input type="number" className="form-input" placeholder="2024" /></div>
          <div><label className="form-label">Capacity (Liters)</label><input type="number" className="form-input" placeholder="10000" /></div>
          <div><label className="form-label">Base Location</label><input className="form-input" placeholder="Depot address" /></div>
          <div><label className="form-label">Assign Driver</label>
            <select className="form-select"><option>Select Driver</option><option>Amit Patel</option><option>Sanjay Verma</option><option>Ravi Teja</option></select>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">{title}</h4>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-gray-500 text-xs">{label}</span>
      <span className="text-gray-800 text-xs font-medium">{value}</span>
    </div>
  );
}
