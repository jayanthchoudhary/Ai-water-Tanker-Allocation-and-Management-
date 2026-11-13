import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardList, Clock, Truck, Package, AlertTriangle, Droplets,
  Plus, Zap, Eye, ArrowRight, TrendingUp, BellRing
} from 'lucide-react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import KpiCard from '../../components/common/KpiCard';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import LoadingState from '../../components/common/LoadingState';
import EmergencyNotificationPopup from '../../components/common/EmergencyNotificationPopup';
import { mockDashboardStats, mockOrders, mockDeliveries, mockPredictions, mockTankers } from '../../data/mockData';
import orderApi from '../../services/orderApi';
import analyticsApi from '../../services/analyticsApi';
import { mapBackendOrder } from '../../utils/orderMapper';

const ORDER_STATUS_COLORS = {
  pending: '#d97706',
  allocated: '#2563eb',
  confirmed: '#4f46e5',
  in_transit: '#0284c7',
  delivered: '#16a34a',
  cancelled: '#9ca3af',
};

export default function AdminDashboard() {
  const [stats, setStats] = useState(mockDashboardStats);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeEmergencyAlert, setActiveEmergencyAlert] = useState(null);
  const [alertDismissed, setAlertDismissed] = useState(false);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        // 1. Fetch real stats from database
        const [statsRes, ordersRes] = await Promise.allSettled([
          analyticsApi.getDashboardStats(),
          orderApi.getAll(),
        ]);

        if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
          const s = statsRes.value.data;
          setStats({
            totalOrders: s.orders?.total ?? mockDashboardStats.totalOrders,
            pendingOrders: s.orders?.pending ?? mockDashboardStats.pendingOrders,
            availableTankers: s.fleet?.available ?? mockDashboardStats.availableTankers,
            totalTankers: s.fleet?.total ?? mockDashboardStats.totalTankers,
            activeDeliveries: s.orders?.active_deliveries ?? mockDashboardStats.activeDeliveries,
            emergencyOrders: s.orders?.emergency ?? mockDashboardStats.emergencyOrders,
            todaysDemand: mockDashboardStats.todaysDemand,
          });
        }

        if (ordersRes.status === 'fulfilled' && ordersRes.value?.data) {
          const raw = ordersRes.value.data.orders || (Array.isArray(ordersRes.value.data) ? ordersRes.value.data : []);
          if (raw.length > 0) {
            setOrders(raw.map(mapBackendOrder));
          } else {
            setOrders([]);
          }
        } else {
          setOrders([]);
        }
      } catch (err) {
        console.warn('[AdminDashboard] Loading fallback data:', err);
        setOrders([]);
      } finally {
        setLoading(false);
      }
    };

    loadDashboardData();
  }, []);

  // Auto-detect and trigger emergency order popup notification for 5-10s
  useEffect(() => {
    if (!loading && !alertDismissed) {
      // Find pending emergency order from real orders
      const pendingEmergency = orders.find(o => o.isEmergency && o.status === 'pending') || orders.find(o => o.isEmergency);
      if (pendingEmergency) {
        const timer = setTimeout(() => {
          setActiveEmergencyAlert(pendingEmergency);
        }, 700);
        return () => clearTimeout(timer);
      }
    }
  }, [loading, alertDismissed, orders]);

  if (loading) return <LoadingState message="Loading dashboard..." fullPage />;

  const displayOrders = orders;

  // Chart data
  const demandChartData = mockPredictions.daily.slice(0, 7);
  const orderStatusData = Object.entries(
    displayOrders.reduce((acc, o) => { acc[o.status] = (acc[o.status] || 0) + 1; return acc; }, {})
  ).map(([name, value]) => ({ name: name.replace(/_/g, ' '), value }));

  const tankerUtilData = mockTankers.map(t => ({ name: t.id, utilization: t.utilization }));

  const recentOrders = [...displayOrders].sort((a, b) => new Date(b.requestDate) - new Date(a.requestDate)).slice(0, 5);
  const emergencyOrders = displayOrders.filter(o => o.isEmergency);
  const activeDeliveries = mockDeliveries.filter(d => ['in_transit', 'assigned', 'picked_up'].includes(d.status));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Admin Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">Operations overview · {new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/admin/orders" className="btn btn-secondary btn-sm">
            <Eye size={14} /> View Orders
          </Link>
          <Link to="/admin/allocations" className="btn btn-primary btn-sm">
            <Zap size={14} /> Run Allocation
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <KpiCard title="Total Orders" value={stats.totalOrders.toLocaleString()} icon={ClipboardList} color="navy" trend="up" trendValue="+12% this month" />
        <KpiCard title="Pending Orders" value={stats.pendingOrders} icon={Clock} color="orange" subtitle="Awaiting allocation" />
        <KpiCard title="Available Tankers" value={`${stats.availableTankers}/${stats.totalTankers}`} icon={Truck} color="green" />
        <KpiCard title="Active Deliveries" value={stats.activeDeliveries} icon={Package} color="blue" trend="up" trendValue="3 en route" />
        <KpiCard title="Emergency Orders" value={stats.emergencyOrders} icon={AlertTriangle} color="red" subtitle="Immediate attention" />
        <KpiCard title="Today's Demand" value={`${(stats.todaysDemand / 1000).toFixed(0)}K L`} icon={Droplets} color="purple" trend="up" trendValue="+8% vs avg" />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Demand Chart */}
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-800">Demand: Actual vs Predicted</h3>
            <Link to="/admin/predictions" className="text-xs text-navy-600 hover:text-navy-800 font-medium flex items-center gap-1">
              View Details <ArrowRight size={12} />
            </Link>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={demandChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v) => new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${v / 1000}K`} />
                <Tooltip formatter={(v) => `${v?.toLocaleString()} L`} labelFormatter={(v) => new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' })} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="actual" stroke="#102a43" strokeWidth={2} dot={{ r: 3 }} name="Actual" />
                <Line type="monotone" dataKey="predicted" stroke="#2563eb" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 3 }} name="Predicted" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Order Status + Tanker Utilization */}
        <div className="grid grid-rows-2 gap-4">
          <div className="card">
            <div className="card-header">
              <h3 className="text-sm font-semibold text-gray-800">Order Status Distribution</h3>
            </div>
            <div className="card-body flex items-center">
              <ResponsiveContainer width="50%" height={120}>
                <PieChart>
                  <Pie data={orderStatusData} cx="50%" cy="50%" innerRadius={30} outerRadius={50} paddingAngle={2} dataKey="value">
                    {orderStatusData.map((entry) => (
                      <Cell key={entry.name} fill={ORDER_STATUS_COLORS[entry.name.replace(/ /g, '_')] || '#9ca3af'} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => v} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex-1 grid grid-cols-2 gap-1">
                {orderStatusData.map((item) => (
                  <div key={item.name} className="flex items-center gap-1.5 text-xs">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: ORDER_STATUS_COLORS[item.name.replace(/ /g, '_')] || '#9ca3af' }} />
                    <span className="text-gray-600 capitalize truncate">{item.name}</span>
                    <span className="font-semibold text-gray-800 ml-auto">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="text-sm font-semibold text-gray-800">Tanker Utilization (%)</h3>
            </div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={90}>
                <BarChart data={tankerUtilData} layout="vertical" barSize={12}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={50} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar dataKey="utilization" fill="#334e68" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Tables Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Orders */}
        <div className="card lg:col-span-2">
          <div className="card-header flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-800">Recent Orders</h3>
            <Link to="/admin/orders" className="text-xs text-navy-600 hover:text-navy-800 font-medium">View All →</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Order ID</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Customer</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Quantity</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Priority</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.map(order => (
                  <tr key={order.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-medium text-navy-700">{order.id}</td>
                    <td className="px-4 py-2.5 text-gray-600">{order.customerName}</td>
                    <td className="px-4 py-2.5 text-gray-600">{order.quantity.toLocaleString()} L</td>
                    <td className="px-4 py-2.5"><PriorityBadge priority={order.priority} /></td>
                    <td className="px-4 py-2.5"><StatusBadge status={order.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Emergency Orders + Active Deliveries */}
        <div className="space-y-4">
          {/* Emergency Orders */}
          <div className="card border-red-200">
            <div className="card-header bg-red-50/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle size={16} className="text-red-500" />
                <h3 className="text-sm font-semibold text-red-800">Emergency Orders ({emergencyOrders.length})</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  const target = emergencyOrders[0] || displayOrders[0] || null;
                  if (target) setActiveEmergencyAlert(target);
                }}
                className="text-[11px] text-red-700 hover:text-red-900 bg-red-100 hover:bg-red-200 border border-red-200/80 px-2 py-0.5 rounded font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                title="Preview emergency popup notification (8s)"
              >
                <BellRing size={12} className="animate-bounce" /> Test Alert
              </button>
            </div>
            <div className="divide-y divide-gray-100">
              {emergencyOrders.length === 0 ? (
                <p className="px-4 py-6 text-sm text-gray-500 text-center">No emergency orders</p>
              ) : (
                emergencyOrders.map(order => (
                  <div key={order.id} className="px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-navy-700">{order.id}</span>
                      <StatusBadge status={order.status} size="sm" />
                    </div>
                    <p className="text-xs text-gray-500 mt-1">{order.customerName} · {order.quantity.toLocaleString()} L</p>
                    <p className="text-[10px] text-gray-400 mt-0.5 truncate">{order.notes}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Active Deliveries */}
          <div className="card">
            <div className="card-header flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-800">Active Deliveries</h3>
              <Link to="/admin/deliveries" className="text-xs text-navy-600 font-medium">View All →</Link>
            </div>
            <div className="divide-y divide-gray-100">
              {activeDeliveries.map(del => (
                <div key={del.id} className="px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-navy-700">{del.id}</span>
                    <StatusBadge status={del.status} size="sm" />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{del.driverName} → {del.customerName}</p>
                  <p className="text-[10px] text-gray-400 mt-0.5">{del.quantity.toLocaleString()} L · {del.distance} km</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="card">
        <div className="card-header">
          <h3 className="text-sm font-semibold text-gray-800">Quick Actions</h3>
        </div>
        <div className="card-body">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Link to="/admin/orders" className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:border-navy-300 hover:bg-navy-50/50 transition-colors">
              <Plus size={18} className="text-navy-600" />
              <span className="text-sm font-medium text-gray-700">New Order</span>
            </Link>
            <Link to="/admin/allocations" className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:border-navy-300 hover:bg-navy-50/50 transition-colors">
              <Zap size={18} className="text-navy-600" />
              <span className="text-sm font-medium text-gray-700">Run Allocation</span>
            </Link>
            <Link to="/admin/tracking" className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:border-navy-300 hover:bg-navy-50/50 transition-colors">
              <TrendingUp size={18} className="text-navy-600" />
              <span className="text-sm font-medium text-gray-700">Live Tracking</span>
            </Link>
            <Link to="/admin/predictions" className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:border-navy-300 hover:bg-navy-50/50 transition-colors">
              <TrendingUp size={18} className="text-navy-600" />
              <span className="text-sm font-medium text-gray-700">AI Predictions</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Floating 8-Second Emergency Alert Notification Popup */}
      <EmergencyNotificationPopup
        order={activeEmergencyAlert}
        duration={8000}
        onClose={() => {
          setActiveEmergencyAlert(null);
          setAlertDismissed(true);
        }}
      />
    </div>
  );
}
