import { useState } from 'react';
import { Eye } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import Modal from '../../components/common/Modal';
import Timeline from '../../components/common/Timeline';
import { useAuth } from '../../context/AuthContext';
import { mockOrders } from '../../data/mockData';

export default function CustomerOrders() {
  const { user } = useAuth();
  const [selected, setSelected] = useState(null);
  const myOrders = mockOrders.filter(o => o.customerId === user?.id);

  const columns = [
    { key: 'id', label: 'Order ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'quantity', label: 'Quantity', sortable: true, render: (v) => `${v?.toLocaleString()} L` },
    { key: 'purpose', label: 'Purpose' },
    { key: 'requestDate', label: 'Date', sortable: true, render: (v) => new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) },
    { key: 'priority', label: 'Priority', render: (v) => <PriorityBadge priority={v} /> },
    { key: 'tankerId', label: 'Tanker', render: (v) => v || '—' },
    { key: 'driverName', label: 'Driver', render: (v) => v || '—' },
    { key: 'estimatedETA', label: 'ETA', render: (v) => v ? new Date(v).toLocaleTimeString('en-IN', { timeStyle: 'short' }) : '—' },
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
      <div>
        <h1 className="text-xl font-bold text-gray-900">My Orders</h1>
        <p className="text-sm text-gray-500">{myOrders.length} orders</p>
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
              <InfoRow label="Status" value={<StatusBadge status={selected.status} />} />
              {selected.tankerId && <InfoRow label="Tanker" value={selected.tankerId} />}
              {selected.driverName && <InfoRow label="Driver" value={selected.driverName} />}
              {selected.estimatedETA && <InfoRow label="ETA" value={new Date(selected.estimatedETA).toLocaleString('en-IN')} />}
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
