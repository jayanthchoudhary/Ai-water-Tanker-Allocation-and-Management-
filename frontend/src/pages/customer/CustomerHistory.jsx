import { useState, useEffect } from 'react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import { useAuth } from '../../context/AuthContext';
import orderApi from '../../services/orderApi';
import { mapBackendOrder } from '../../utils/orderMapper';

export default function CustomerHistory() {
  const { user } = useAuth();
  const [completedOrders, setCompletedOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      setLoading(true);
      try {
        const res = await orderApi.getAll();
        const raw = res?.data?.orders || (Array.isArray(res?.data) ? res.data : []);
        const filtered = raw
          .map(mapBackendOrder)
          .filter(o => ['delivered', 'cancelled'].includes(o.status));
        setCompletedOrders(filtered);
      } catch (err) {
        setCompletedOrders([]);
      } finally {
        setLoading(false);
      }
    };
    fetchHistory();
  }, [user]);

  const columns = [
    { key: 'id', label: 'Order ID', sortable: true, render: (v) => <span className="font-semibold text-navy-700">{v}</span> },
    { key: 'quantity', label: 'Quantity', sortable: true, render: (v) => `${v?.toLocaleString()} L` },
    { key: 'purpose', label: 'Purpose', render: (v) => <span className="capitalize">{v}</span> },
    { key: 'requestDate', label: 'Ordered', sortable: true, render: (v) => new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) },
    { key: 'deliveryDate', label: 'Delivered', render: (v) => v ? new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—' },
    { key: 'priority', label: 'Priority', render: (v) => <PriorityBadge priority={v} /> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} /> },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Order History</h1>
        <p className="text-sm text-gray-500">{completedOrders.length} past completed/delivered order(s)</p>
      </div>
      <DataTable columns={columns} data={completedOrders} pageSize={10} emptyMessage={loading ? "Loading order history..." : "No order history yet."} />
    </div>
  );
}
