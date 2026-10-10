import { Link } from 'react-router-dom';
import { ClipboardList, Plus, MapPin, History, Droplets, Clock, Truck } from 'lucide-react';
import KpiCard from '../../components/common/KpiCard';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { mockOrders, mockDeliveries } from '../../data/mockData';

export default function CustomerDashboard() {
  const { user } = useAuth();
  const myOrders = mockOrders.filter(o => o.customerId === user?.id);
  const activeOrders = myOrders.filter(o => ['pending', 'allocated', 'confirmed', 'in_transit'].includes(o.status));
  const myDeliveries = mockDeliveries.filter(d => myOrders.some(o => o.id === d.orderId));
  const activeDeliveries = myDeliveries.filter(d => d.status !== 'delivered');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Welcome, {user?.name?.split(' ')[0]}</h1>
          <p className="text-sm text-gray-500">Your water supply dashboard</p>
        </div>
        <Link to="/customer/create-order" className="btn btn-primary"><Plus size={16} /> New Order</Link>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard title="Total Orders" value={myOrders.length} icon={ClipboardList} color="navy" />
        <KpiCard title="Active Orders" value={activeOrders.length} icon={Clock} color="orange" />
        <KpiCard title="Active Deliveries" value={activeDeliveries.length} icon={Truck} color="blue" />
        <KpiCard title="Total Volume" value={`${(myOrders.reduce((sum, o) => sum + o.quantity, 0) / 1000).toFixed(0)}K L`} icon={Droplets} color="green" />
      </div>

      {/* Active Orders */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Active Orders</h3>
          <Link to="/customer/orders" className="text-xs text-navy-600 hover:text-navy-800 font-medium">View All →</Link>
        </div>
        {activeOrders.length === 0 ? (
          <div className="px-6 py-8 text-center text-gray-500 text-sm">No active orders. <Link to="/customer/create-order" className="text-navy-600 font-medium">Place a new order</Link></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Order ID</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Quantity</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Purpose</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Tanker</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">ETA</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {activeOrders.map(order => (
                  <tr key={order.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-medium text-navy-700">{order.id}</td>
                    <td className="px-4 py-2.5">{order.quantity.toLocaleString()} L</td>
                    <td className="px-4 py-2.5">{order.purpose}</td>
                    <td className="px-4 py-2.5">{order.tankerId || '—'}</td>
                    <td className="px-4 py-2.5 text-xs">{order.estimatedETA ? new Date(order.estimatedETA).toLocaleTimeString('en-IN', { timeStyle: 'short' }) : '—'}</td>
                    <td className="px-4 py-2.5"><StatusBadge status={order.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Link to="/customer/create-order" className="card p-4 flex flex-col items-center gap-2 hover:shadow-md transition-shadow text-center">
          <Plus size={20} className="text-navy-600" />
          <span className="text-sm font-medium text-gray-700">Create Order</span>
        </Link>
        <Link to="/customer/orders" className="card p-4 flex flex-col items-center gap-2 hover:shadow-md transition-shadow text-center">
          <ClipboardList size={20} className="text-navy-600" />
          <span className="text-sm font-medium text-gray-700">My Orders</span>
        </Link>
        <Link to="/customer/track" className="card p-4 flex flex-col items-center gap-2 hover:shadow-md transition-shadow text-center">
          <MapPin size={20} className="text-navy-600" />
          <span className="text-sm font-medium text-gray-700">Track Delivery</span>
        </Link>
        <Link to="/customer/history" className="card p-4 flex flex-col items-center gap-2 hover:shadow-md transition-shadow text-center">
          <History size={20} className="text-navy-600" />
          <span className="text-sm font-medium text-gray-700">Order History</span>
        </Link>
      </div>
    </div>
  );
}
