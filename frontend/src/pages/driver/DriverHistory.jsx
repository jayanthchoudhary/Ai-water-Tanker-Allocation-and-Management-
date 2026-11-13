import { useState, useEffect } from 'react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import deliveryApi from '../../services/deliveryApi';

export default function DriverHistory() {
  const { user } = useAuth();
  const [completed, setCompleted] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      setLoading(true);
      try {
        const res = await deliveryApi.getAll();
        const raw = res?.data?.deliveries || (Array.isArray(res?.data) ? res.data : []);
        const finished = raw
          .filter(d => d.status === 'completed' || d.status === 'delivered')
          .map(d => ({
            id: d.id,
            orderId: d.order_id,
            customerName: d.customer_name || 'Customer',
            tankerId: d.tanker_id || 'Tanker',
            quantity: d.quantity || d.actual_quantity_litres || 10000,
            distance: d.distance || 0,
            destination: d.destination || { address: 'Destination' },
            status: d.status || 'delivered',
            completionTime: d.completion_time ? new Date(d.completion_time).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—',
          }));
        setCompleted(finished);
      } catch (err) {
        console.warn('[DriverHistory] Error loading history:', err);
        setCompleted([]);
      } finally {
        setLoading(false);
      }
    };

    fetchHistory();
  }, [user]);

  const columns = [
    { key: 'id', label: 'Delivery ID', sortable: true, render: (v) => <span className="font-semibold text-navy-700">{v}</span> },
    { key: 'orderId', label: 'Order', render: (v) => <span className="font-medium text-navy-600">{v}</span> },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'tankerId', label: 'Tanker' },
    { key: 'quantity', label: 'Quantity', render: (v) => `${v?.toLocaleString()} L` },
    { key: 'distance', label: 'Distance', render: (v) => `${v} km` },
    { key: 'destination', label: 'Destination', render: (_, row) => <span className="text-xs truncate max-w-[180px] block">{row.destination?.address}</span> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} /> },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Delivery History</h1>
        <p className="text-sm text-gray-500">{completed.length} completed delivery trip(s)</p>
      </div>
      <DataTable
        columns={columns}
        data={completed}
        pageSize={10}
        emptyMessage={loading ? "Loading delivery history..." : "No completed delivery trips yet."}
      />
    </div>
  );
}
