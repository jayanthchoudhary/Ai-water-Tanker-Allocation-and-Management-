import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Plus, Droplets, Clock, Truck } from 'lucide-react';
import KpiCard from '../../components/common/KpiCard';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import { useAuth } from '../../context/AuthContext';
import orderApi from '../../services/orderApi';
import { mapBackendOrder } from '../../utils/orderMapper';

export default function CustomerDashboard() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchMyOrders = async () => {
      setLoading(true);
      try {
        const res = await orderApi.getAll();
        const raw = res?.data?.orders || (Array.isArray(res?.data) ? res.data : []);
        setOrders(raw.map(mapBackendOrder));
      } catch (err) {
        console.warn('[CustomerDashboard] Failed to load orders from database:', err);
        setOrders([]);
      } finally {
        setLoading(false);
      }
    };

    fetchMyOrders();
  }, [user]);

  const activeOrders = orders.filter(o => ['pending', 'allocated', 'confirmed', 'in_transit'].includes(o.status));
  const activeDeliveries = orders.filter(o => ['allocated', 'confirmed', 'in_transit'].includes(o.status));
  const totalVolume = orders.reduce((sum, o) => sum + (o.quantity || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Welcome, {user?.name?.split(' ')[0] || 'Customer'}</h1>
          <p className="text-sm text-gray-500">Your water supply dashboard</p>
        </div>
        <Link to="/customer/create-order" className="btn btn-primary cursor-pointer"><Plus size={16} /> New Order</Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard title="Total Orders" value={orders.length} icon={ClipboardList} color="navy" />
        <KpiCard title="Active Orders" value={activeOrders.length} icon={Clock} color="orange" />
        <KpiCard title="Active Deliveries" value={activeDeliveries.length} icon={Truck} color="blue" />
        <KpiCard title="Total Volume" value={`${(totalVolume / 1000).toFixed(0)}K L`} icon={Droplets} color="green" />
      </div>

      {/* Active Orders */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Active Orders</h3>
          <Link to="/customer/orders" className="text-xs text-navy-600 hover:text-navy-800 font-medium">View All →</Link>
        </div>
        {activeOrders.length === 0 ? (
          <div className="px-6 py-8 text-center text-gray-500 text-sm">
            No active orders. <Link to="/customer/create-order" className="text-navy-600 font-medium hover:underline">Place a new order</Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Order ID</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Quantity</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Priority</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Purpose</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {activeOrders.map(order => (
                  <tr key={order.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-semibold text-navy-700">{order.id}</td>
                    <td className="px-4 py-2.5 text-gray-600">{order.quantity.toLocaleString()} L</td>
                    <td className="px-4 py-2.5"><PriorityBadge priority={order.priority} /></td>
                    <td className="px-4 py-2.5 text-gray-600 capitalize">{order.purpose}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={order.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
