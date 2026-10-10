import { Eye } from 'lucide-react';
import { useState } from 'react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Timeline from '../../components/common/Timeline';
import { useAuth } from '../../context/AuthContext';
import { mockDeliveries, mockDrivers } from '../../data/mockData';

export default function DriverDeliveries() {
  const { user } = useAuth();
  const driver = mockDrivers.find(d => d.id === user?.id) || mockDrivers[0];
  const myDeliveries = mockDeliveries.filter(d => d.driverId === driver.id);
  const [selected, setSelected] = useState(null);

  const columns = [
    { key: 'id', label: 'Delivery ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'orderId', label: 'Order' },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'tankerId', label: 'Tanker' },
    { key: 'quantity', label: 'Quantity', render: (v) => `${v?.toLocaleString()} L` },
    { key: 'distance', label: 'Distance', render: (v) => `${v} km` },
    { key: 'destination', label: 'Destination', render: (_, row) => <span className="text-xs truncate max-w-[160px] block">{row.destination?.address}</span> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} /> },
    { key: 'actions', label: '', render: (_, row) => (
      <button onClick={(e) => { e.stopPropagation(); setSelected(row); }} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-navy-600 cursor-pointer"><Eye size={16} /></button>
    )},
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Assigned Deliveries</h1>
        <p className="text-sm text-gray-500">{myDeliveries.length} deliveries assigned to you</p>
      </div>
      <DataTable columns={columns} data={myDeliveries} onRowClick={setSelected} pageSize={8} />
      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Delivery ${selected?.id}`} size="md">
        {selected && (
          <div className="space-y-4">
            <div className="space-y-2">
              <InfoRow label="Order" value={selected.orderId} />
              <InfoRow label="Customer" value={selected.customerName} />
              <InfoRow label="Quantity" value={`${selected.quantity.toLocaleString()} L`} />
              <InfoRow label="Distance" value={`${selected.distance} km`} />
              <InfoRow label="Pickup" value={selected.pickup.address} />
              <InfoRow label="Destination" value={selected.destination.address} />
              <InfoRow label="Status" value={<StatusBadge status={selected.status} />} />
            </div>
            <h4 className="text-xs font-semibold text-gray-500 uppercase">Timeline</h4>
            <Timeline items={selected.timeline} />
          </div>
        )}
      </Modal>
    </div>
  );
}

function InfoRow({ label, value }) {
  return <div className="flex items-center justify-between text-sm"><span className="text-gray-500 text-xs">{label}</span><span className="text-gray-800 text-xs font-medium text-right max-w-[250px]">{value}</span></div>;
}
