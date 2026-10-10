import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { mockDeliveries, mockDrivers } from '../../data/mockData';

export default function DriverHistory() {
  const { user } = useAuth();
  const driver = mockDrivers.find(d => d.id === user?.id) || mockDrivers[0];
  const completed = mockDeliveries.filter(d => d.driverId === driver.id && d.status === 'delivered');

  const columns = [
    { key: 'id', label: 'Delivery ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'orderId', label: 'Order' },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'tankerId', label: 'Tanker' },
    { key: 'quantity', label: 'Quantity', render: (v) => `${v?.toLocaleString()} L` },
    { key: 'distance', label: 'Distance', render: (v) => `${v} km` },
    { key: 'destination', label: 'Destination', render: (_, row) => <span className="text-xs truncate max-w-[160px] block">{row.destination?.address}</span> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} /> },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Delivery History</h1>
        <p className="text-sm text-gray-500">{completed.length} completed deliveries</p>
      </div>
      <DataTable columns={columns} data={completed} pageSize={10} emptyMessage="No delivery history yet." />
    </div>
  );
}
