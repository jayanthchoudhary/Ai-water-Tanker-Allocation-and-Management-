import { useState, useMemo, useEffect, useCallback } from 'react';
import { Search, Eye, X, RefreshCw } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Timeline from '../../components/common/Timeline';
import deliveryApi from '../../services/deliveryApi';

const DELIVERY_STATUS_OPTIONS = [
  'scheduled',
  'en_route_pickup',
  'at_pickup',
  'en_route_delivery',
  'arrived',
  'completed',
  'failed',
];

export default function AdminDeliveries() {
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState(null);

  const fetchDeliveries = useCallback(async () => {
    setLoading(true);
    try {
      const res = await deliveryApi.getAll();
      const raw = res?.data?.deliveries || (Array.isArray(res?.data) ? res.data : []);
      const mapped = raw.map(d => ({
        id: d.id,
        orderId: d.order_id,
        customerName: d.customer_name || 'Customer',
        driverName: d.driver_name || `Driver #${d.driver_id}`,
        tankerId: d.tanker_vehicle ? `${d.tanker_id} (${d.tanker_vehicle})` : d.tanker_id,
        quantity: d.quantity || 0,
        distance: d.distance || 0,
        travelMin: d.estimated_travel_min || 0,
        routeSequence: d.route_sequence || 1,
        pickup: d.pickup || { address: 'Regional Water Depot' },
        destination: d.destination || { address: 'Delivery Destination' },
        status: d.delivery_status || d.status || 'scheduled',
        timeline: d.timeline || [],
      }));
      setDeliveries(mapped);
    } catch (err) {
      console.warn('[AdminDeliveries] Failed to load deliveries:', err);
      setDeliveries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDeliveries();
  }, [fetchDeliveries]);

  const filtered = useMemo(() => {
    let data = [...deliveries];
    if (search) {
      const s = search.toLowerCase();
      data = data.filter(
        d =>
          d.id?.toLowerCase().includes(s) ||
          d.driverName?.toLowerCase().includes(s) ||
          d.customerName?.toLowerCase().includes(s) ||
          d.orderId?.toLowerCase().includes(s)
      );
    }
    if (statusFilter) data = data.filter(d => d.status === statusFilter);
    return data;
  }, [deliveries, search, statusFilter]);

  const columns = [
    { key: 'id', label: 'Delivery ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'orderId', label: 'Order', render: (v) => <span className="text-xs text-gray-600">{v}</span> },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'driverName', label: 'Driver', sortable: true },
    { key: 'tankerId', label: 'Tanker' },
    { key: 'quantity', label: 'Quantity', sortable: true, render: (v) => `${v?.toLocaleString()} L` },
    { key: 'distance', label: 'Distance', sortable: true, render: (v, row) => `${v} km · ${row.travelMin}m` },
    { key: 'destination', label: 'Destination', render: (_, row) => <span className="text-xs truncate max-w-[160px] block">{row.destination?.address}</span> },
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
          <h1 className="text-xl font-bold text-gray-900">Deliveries</h1>
          <p className="text-sm text-gray-500">{filtered.length} deliveries from database</p>
        </div>
        <button onClick={fetchDeliveries} disabled={loading} className="btn btn-secondary btn-sm self-start sm:self-auto cursor-pointer">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200">
            <Search size={16} className="text-gray-400" />
            <input
              type="text"
              placeholder="Search deliveries..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-transparent text-sm outline-none w-full"
            />
            {search && <button onClick={() => setSearch('')} className="cursor-pointer"><X size={14} className="text-gray-400" /></button>}
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="form-select w-auto">
            <option value="">All Statuses</option>
            {DELIVERY_STATUS_OPTIONS.map(s => <option key={s} value={s}>{s.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</option>)}
          </select>
        </div>
      </div>

      <DataTable columns={columns} data={filtered} onRowClick={setSelected} pageSize={8} />

      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Delivery ${selected?.id}`} size="lg">
        {selected && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <Section title="Delivery Info">
                <InfoRow label="Order" value={selected.orderId} />
                <InfoRow label="Customer" value={selected.customerName} />
                <InfoRow label="Driver" value={selected.driverName} />
                <InfoRow label="Tanker" value={selected.tankerId} />
                <InfoRow label="Route Stop" value={`#${selected.routeSequence}`} />
                <InfoRow label="Quantity" value={`${selected.quantity.toLocaleString()} L`} />
                <InfoRow label="Distance / ETA" value={`${selected.distance} km · ${selected.travelMin} min`} />
                <InfoRow label="Status" value={<StatusBadge status={selected.status} />} />
              </Section>
              <Section title="Locations">
                <InfoRow label="Pickup" value={selected.pickup.address} />
                <InfoRow label="Destination" value={selected.destination.address} />
              </Section>
            </div>
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">Delivery Timeline</h4>
              <Timeline items={selected.timeline} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Section({ title, children }) {
  return <div><h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">{title}</h4><div className="space-y-2">{children}</div></div>;
}
function InfoRow({ label, value }) {
  return <div className="flex items-center justify-between text-sm"><span className="text-gray-500 text-xs">{label}</span><span className="text-gray-800 text-xs font-medium text-right max-w-[200px]">{value}</span></div>;
}
