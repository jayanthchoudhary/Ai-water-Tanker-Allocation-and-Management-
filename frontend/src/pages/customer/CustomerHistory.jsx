import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import { useAuth } from '../../context/AuthContext';
import { mockOrders } from '../../data/mockData';

export default function CustomerHistory() {
  const { user } = useAuth();
  const completedOrders = mockOrders.filter(o => o.customerId === user?.id && ['delivered', 'cancelled'].includes(o.status));

  const columns = [
    { key: 'id', label: 'Order ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'quantity', label: 'Quantity', sortable: true, render: (v) => `${v?.toLocaleString()} L` },
    { key: 'purpose', label: 'Purpose' },
    { key: 'requestDate', label: 'Ordered', sortable: true, render: (v) => new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) },
    { key: 'deliveryDate', label: 'Delivered', render: (v) => v ? new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—' },
    { key: 'priority', label: 'Priority', render: (v) => <PriorityBadge priority={v} /> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} /> },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Order History</h1>
        <p className="text-sm text-gray-500">{completedOrders.length} past orders</p>
      </div>
      <DataTable columns={columns} data={completedOrders} pageSize={10} emptyMessage="No order history yet." />
    </div>
  );
}
