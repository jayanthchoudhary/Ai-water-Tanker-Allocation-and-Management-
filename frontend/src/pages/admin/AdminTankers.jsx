import { useState, useMemo, useEffect } from 'react';
import { Search, Plus, Eye, X, Fuel, Truck, RefreshCw } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import { TANKER_STATUSES } from '../../data/mockData';
import tankerApi from '../../services/tankerApi';
import { useToast } from '../../context/ToastContext';

export default function AdminTankers() {
  const [tankers, setTankers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newTanker, setNewTanker] = useState({
    vehicle_number: '',
    capacity_litres: 10000,
    fuel_type: 'diesel',
  });
  const { success, error: showError } = useToast();

  const fetchTankers = async () => {
    setLoading(true);
    try {
      const res = await tankerApi.getAll();
      const raw = res?.data?.tankers || (Array.isArray(res?.data) ? res.data : []);
      const mapped = raw.map(t => ({
        id: `TK-${String(t.id).padStart(3, '0')}`,
        rawId: t.id,
        vehicleNumber: t.vehicle_number || t.vehicleNumber,
        capacity: t.capacity_litres || t.capacity || 10000,
        fuelType: t.fuel_type || 'diesel',
        driverName: t.driver_name || null,
        location: { address: 'Water Board Depot, Anna Salai' },
        utilization: t.status === 'in_transit' ? 85 : 0,
        fuelLevel: 80,
        status: t.status || 'available',
      }));
      setTankers(mapped);
    } catch (err) {
      console.warn('[AdminTankers] Error loading tankers:', err);
      setTankers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTankers();
  }, []);

  const handleCreateTanker = async () => {
    if (!newTanker.vehicle_number.trim()) {
      showError('Vehicle number is required');
      return;
    }
    try {
      await tankerApi.create({
        vehicle_number: newTanker.vehicle_number.trim().toUpperCase(),
        capacity_litres: Number(newTanker.capacity_litres) || 10000,
        fuel_type: newTanker.fuel_type || 'diesel',
        status: 'available',
      });
      success('Tanker added to fleet successfully!');
      setShowAdd(false);
      setNewTanker({ vehicle_number: '', capacity_litres: 10000, fuel_type: 'diesel' });
      await fetchTankers();
    } catch (err) {
      showError(err.response?.data?.detail || 'Failed to add tanker');
    }
  };

  const filtered = useMemo(() => {
    let data = [...tankers];
    if (search) {
      const s = search.toLowerCase();
      data = data.filter(t => t.id.toLowerCase().includes(s) || t.vehicleNumber.toLowerCase().includes(s) || t.driverName?.toLowerCase().includes(s));
    }
    if (statusFilter) data = data.filter(t => t.status === statusFilter);
    return data;
  }, [tankers, search, statusFilter]);

  const columns = [
    { key: 'id', label: 'Tanker ID', sortable: true, render: (v) => <span className="font-semibold text-navy-700">{v}</span> },
    { key: 'vehicleNumber', label: 'Vehicle No.', sortable: true, render: (v) => <span className="font-mono text-xs font-semibold">{v}</span> },
    { key: 'capacity', label: 'Capacity', sortable: true, render: (v) => `${(v / 1000).toFixed(0)}K L` },
    { key: 'fuelType', label: 'Fuel Type', render: (v) => <span className="capitalize text-xs">{v}</span> },
    { key: 'driverName', label: 'Assigned Driver', render: (v) => v ? <span className="text-gray-800 font-medium text-xs">{v}</span> : <span className="text-gray-400 text-xs">Unassigned</span> },
    { key: 'location', label: 'Location', render: (_, row) => <span className="text-xs truncate max-w-[160px] block">{row.location?.address}</span> },
    { key: 'status', label: 'Status', sortable: true, render: (v) => <StatusBadge status={v} /> },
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
          <h1 className="text-xl font-bold text-gray-900">Fleet Management</h1>
          <p className="text-sm text-gray-500">{filtered.length} water tankers registered in fleet</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchTankers}
            disabled={loading}
            className="btn btn-secondary btn-sm flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button onClick={() => setShowAdd(true)} className="btn btn-primary btn-sm flex items-center gap-1 cursor-pointer">
            <Plus size={15} /> Add Tanker
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200">
            <Search size={16} className="text-gray-400" />
            <input
              type="text"
              placeholder="Search by ID, vehicle, driver..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-transparent text-sm outline-none w-full"
            />
            {search && <button onClick={() => setSearch('')} className="cursor-pointer"><X size={14} className="text-gray-400" /></button>}
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="form-select w-auto min-w-[140px] text-xs">
            <option value="">All Statuses</option>
            {TANKER_STATUSES.map(s => <option key={s} value={s}>{s.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</option>)}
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
            <Truck size={28} className="mx-auto text-gray-400 mb-2" />
            <p className="font-medium">No tankers found</p>
          </div>
        }
      />

      {/* Detail Modal */}
      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Tanker ${selected?.id}`} size="md">
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-xl text-xs">
              <div>
                <span className="text-gray-400 block text-[11px]">Vehicle Number</span>
                <span className="font-mono font-bold text-gray-800">{selected.vehicleNumber}</span>
              </div>
              <div>
                <span className="text-gray-400 block text-[11px]">Water Capacity</span>
                <span className="font-semibold text-gray-800">{selected.capacity?.toLocaleString()} Litres</span>
              </div>
              <div>
                <span className="text-gray-400 block text-[11px]">Fuel Type</span>
                <span className="capitalize font-medium text-gray-700">{selected.fuelType}</span>
              </div>
              <div>
                <span className="text-gray-400 block text-[11px]">Status</span>
                <div className="mt-0.5"><StatusBadge status={selected.status} /></div>
              </div>
              <div className="col-span-2">
                <span className="text-gray-400 block text-[11px]">Assigned Driver</span>
                <span className="font-semibold text-navy-800">{selected.driverName || 'Unassigned (Available for dynamic pairing)'}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Tanker Modal */}
      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="Add New Water Tanker" size="md">
        <div className="space-y-3.5">
          <div>
            <label className="form-label text-xs">Vehicle Plate Number *</label>
            <input
              type="text"
              className="form-input uppercase font-mono text-xs"
              placeholder="e.g. TN09XY9999"
              value={newTanker.vehicle_number}
              onChange={e => setNewTanker({ ...newTanker, vehicle_number: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label text-xs">Water Capacity (Litres) *</label>
            <input
              type="number"
              className="form-input text-xs"
              placeholder="10000"
              value={newTanker.capacity_litres}
              onChange={e => setNewTanker({ ...newTanker, capacity_litres: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label text-xs">Fuel Type</label>
            <select
              className="form-select text-xs"
              value={newTanker.fuel_type}
              onChange={e => setNewTanker({ ...newTanker, fuel_type: e.target.value })}
            >
              <option value="diesel">Diesel</option>
              <option value="cng">CNG</option>
              <option value="electric">Electric</option>
            </select>
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button onClick={() => setShowAdd(false)} className="btn btn-secondary btn-sm cursor-pointer">Cancel</button>
            <button onClick={handleCreateTanker} className="btn btn-primary btn-sm cursor-pointer">Save Tanker</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
