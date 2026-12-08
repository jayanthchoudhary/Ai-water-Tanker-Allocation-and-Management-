import { useState, useEffect } from 'react';
import { Eye, RefreshCw } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import Modal from '../../components/common/Modal';
import Timeline from '../../components/common/Timeline';
import { useAuth } from '../../context/AuthContext';
import { mockOrders } from '../../data/mockData';
import orderApi from '../../services/orderApi';
import { mapBackendOrder } from '../../utils/orderMapper';

export default function CustomerOrders() {
  const { user } = useAuth();
  const [selected, setSelected] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const res = await orderApi.getAll();
      const rawList = res?.data?.orders || (Array.isArray(res?.data) ? res.data : []);
      if (rawList.length > 0) {
        const mapped = rawList.map(mapBackendOrder);
        setOrders(mapped);
      } else {
        setOrders([]);
      }
    } catch (err) {
      console.warn('[CustomerOrders] Failed to load orders from database:', err);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [user]);

  const myOrders = orders;

  const columns = [
    { key: 'id', label: 'Order ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'quantity', label: 'Quantity', sortable: true, render: (v) => `${v?.toLocaleString()} L` },
    { key: 'purpose', label: 'Purpose' },
    { key: 'requestDate', label: 'Date', sortable: true, render: (v) => new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) },
    {
      key: 'priority',
      label: 'Priority',
      render: (v, row) => (
        <div className="flex items-center gap-1.5 flex-wrap">
          <PriorityBadge priority={v} />
          {row.isEmergency && (
            <span className="text-[10px] font-bold uppercase bg-red-100 text-red-700 px-1.5 py-0.5 rounded">
              🚨 Emergency
            </span>
          )}
        </div>
      ),
    },
    { key: 'tankerId', label: 'Tanker', render: (v) => v || '—' },
    { key: 'driverName', label: 'Driver', render: (v) => v || '—' },
    {
      key: 'estimatedETA',
      label: 'ETA',
      render: (v) => {
        if (!v) return '—';
        const d = new Date(v);
        return Number.isNaN(d.getTime()) ? v : d.toLocaleTimeString('en-IN', { timeStyle: 'short' });
      },
    },
    { key: 'status', label: 'Status', sortable: true, render: (v) => <StatusBadge status={v} /> },
    { key: 'actions', label: '', render: (_, row) => (
      <button onClick={(e) => { e.stopPropagation(); setSelected(row); }} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-navy-600 cursor-pointer"><Eye size={16} /></button>
    )},
  ];

  const timeline = selected ? [
    { status: 'Order Placed', time: selected.requestDate, note: 'Your order has been placed' },
    ...(selected.status !== 'pending' && selected.status !== 'cancelled' ? [{ status: 'Allocated', time: selected.requestDate, note: `Tanker ${selected.tankerId} assigned` }] : []),
    ...(selected.status === 'in_transit' || selected.status === 'delivered' ? [{ status: 'In Transit', time: selected.requestDate, note: `${selected.driverName} is on the way` }] : []),
    ...(selected.status === 'delivered' ? [{ status: 'Delivered', time: selected.deliveryDate, note: 'Delivery completed' }] : []),
  ] : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">My Orders</h1>
          <p className="text-sm text-gray-500">{myOrders.length} orders retrieved from database</p>
        </div>
        <button
          type="button"
          onClick={fetchOrders}
          disabled={loading}
          className="btn btn-secondary btn-sm flex items-center gap-1.5 cursor-pointer"
          title="Refresh orders from database"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>
      <DataTable columns={columns} data={myOrders} onRowClick={setSelected} pageSize={8} emptyMessage="You haven't placed any orders yet." />
      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Order ${selected?.id}`} size="lg">
        {selected && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">Order Details</h4>
              <InfoRow label="Quantity" value={`${selected.quantity.toLocaleString()} L`} />
              <InfoRow label="Purpose" value={selected.purpose} />
              <InfoRow label="Address" value={selected.location.address} />
              <InfoRow label="Priority" value={<PriorityBadge priority={selected.priority} />} />
              <InfoRow
                label="Emergency"
                value={
                  selected.isEmergency ? (
                    <span className="text-red-600 font-bold text-xs bg-red-50 px-2 py-0.5 rounded border border-red-200">
                      🚨 Auto-Verified Emergency
                    </span>
                  ) : (
                    <span className="text-gray-500 text-xs">Standard</span>
                  )
                }
              />
              {selected.emergencyReason && (
                <div className="p-2 bg-amber-50 rounded text-[11px] text-amber-900 border border-amber-200">
                  <span className="font-semibold block mb-0.5">AI Classification:</span>
                  {selected.emergencyReason}
                </div>
              )}
              <InfoRow label="Status" value={<StatusBadge status={selected.status} />} />
              {selected.tankerId && <InfoRow label="Tanker" value={selected.tankerId} />}
              {selected.driverName && <InfoRow label="Driver" value={selected.driverName} />}
              {selected.estimatedETA && (
                <InfoRow
                  label="ETA"
                  value={Number.isNaN(new Date(selected.estimatedETA).getTime()) ? selected.estimatedETA : new Date(selected.estimatedETA).toLocaleString('en-IN')}
                />
              )}
              {selected.notes && <InfoRow label="Notes" value={selected.notes} />}
            </div>
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">Tracking</h4>
              <Timeline items={timeline} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function InfoRow({ label, value }) {
  return <div className="flex items-center justify-between text-sm"><span className="text-gray-500 text-xs">{label}</span><span className="text-gray-800 text-xs font-medium text-right max-w-[200px]">{value}</span></div>;
}
