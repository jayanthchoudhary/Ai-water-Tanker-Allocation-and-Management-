import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardList, Clock, Truck, Package, AlertTriangle, Droplets,
  Plus, Zap, Eye, ArrowRight, TrendingUp, BellRing, Compass, Users
} from 'lucide-react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import KpiCard from '../../components/common/KpiCard';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import LoadingState from '../../components/common/LoadingState';
import EmergencyNotificationPopup from '../../components/common/EmergencyNotificationPopup';
import orderApi from '../../services/orderApi';
import analyticsApi from '../../services/analyticsApi';
import predictionApi from '../../services/predictionApi';
import deliveryApi from '../../services/deliveryApi';
import operatorApi from '../../services/operatorApi';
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
  const [stats, setStats] = useState({
    totalOrders: 0,
    pendingOrders: 0,
    availableTankers: 0,
    totalTankers: 0,
    activeDeliveries: 0,
    emergencyOrders: 0,
    todaysDemand: 0,
  });
  const [orders, setOrders] = useState([]);
  const [demandChartData, setDemandChartData] = useState([]);
  const [tankerUtilData, setTankerUtilData] = useState([]);
  const [activeDeliveries, setActiveDeliveries] = useState([]);
  const [operatorHubs, setOperatorHubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeEmergencyAlert, setActiveEmergencyAlert] = useState(null);
  const [alertDismissed, setAlertDismissed] = useState(false);

  useEffect(() => {
    const loadDashboardData = async () => {
      try {
        const [statsRes, ordersRes, predRes, utilRes, activeDelRes, opsRes] = await Promise.allSettled([
          analyticsApi.getDashboardStats(),
          orderApi.getAll(),
          predictionApi.getDailyPredictions(),
          analyticsApi.getTankerUtilization(),
          deliveryApi.getActive(),
          operatorApi.listOperators(),
        ]);

        if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
          const s = statsRes.value.data;
          setStats({
            totalOrders: s.orders?.total ?? 0,
            pendingOrders: s.orders?.pending ?? 0,
            availableTankers: s.fleet?.available ?? 0,
            totalTankers: s.fleet?.total ?? 0,
            activeDeliveries: s.orders?.active_deliveries ?? 0,
            emergencyOrders: s.orders?.emergency ?? 0,
            todaysDemand: s.demand?.predicted_daily_litres ?? s.demand?.pending_requested_litres ?? 0,
          });
        }

        if (ordersRes.status === 'fulfilled' && ordersRes.value?.data) {
          const raw = ordersRes.value.data.orders || (Array.isArray(ordersRes.value.data) ? ordersRes.value.data : []);
          setOrders(raw.map(mapBackendOrder));
        } else {
          setOrders([]);
        }

        if (predRes.status === 'fulfilled' && Array.isArray(predRes.value?.data)) {
          setDemandChartData(predRes.value.data.slice(-14));
        }

        if (utilRes.status === 'fulfilled' && Array.isArray(utilRes.value?.data)) {
          setTankerUtilData(
            utilRes.value.data.map(t => ({
              name: t.vehicle,
              utilization: t.status === 'in_transit' ? Math.max(50, Math.min(100, (t.trips || 1) * 25)) : Math.min(100, (t.trips || 0) * 20),
              trips: t.trips || 0,
            }))
          );
        }

        if (activeDelRes.status === 'fulfilled' && Array.isArray(activeDelRes.value?.data)) {
          setActiveDeliveries(
            activeDelRes.value.data.map(d => ({
              id: d.id,
              status: d.delivery_status || d.status,
              driverName: d.driver_name || `Driver #${d.driver_id}`,
              customerName: d.customer_name || 'Customer',
              quantity: d.quantity || 0,
              distance: d.distance || 0,
            }))
          );
        }

        if (opsRes.status === 'fulfilled' && Array.isArray(opsRes.value?.data)) {
          setOperatorHubs(opsRes.value.data);
        }
      } catch (err) {
        console.warn('[AdminDashboard] Error loading dashboard data:', err);
        setOrders([]);
      } finally {
        setLoading(false);
      }
    };

    loadDashboardData();
    const id = setInterval(() => {
      operatorApi.listOperators()
        .then(res => {
          if (Array.isArray(res?.data)) setOperatorHubs(res.data);
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(id);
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
  const orderStatusData = Object.entries(
    displayOrders.reduce((acc, o) => { acc[o.status] = (acc[o.status] || 0) + 1; return acc; }, {})
  ).map(([name, value]) => ({ name: name.replace(/_/g, ' '), value }));

  const recentOrders = [...displayOrders].sort((a, b) => new Date(b.requestDate) - new Date(a.requestDate)).slice(0, 5);
  const emergencyOrders = displayOrders.filter(o => o.isEmergency);

  return (
    <div className="space-y-6">
      {/* Hero Command Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] p-6 text-white shadow-lg shadow-slate-900/10 border border-slate-800/80">
        <div className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-[11px] font-semibold text-blue-200 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Command Overview · {new Date().toLocaleDateString('en-IN', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">Water Logistics Control Center</h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              {stats.pendingOrders} pending order(s) · {stats.availableTankers}/{stats.totalTankers} tankers ready · {stats.emergencyOrders} emergency alert(s)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link to="/admin/orders" className="btn btn-sm bg-white/10 hover:bg-white/15 text-white border border-white/15">
              <Eye size={14} /> View Orders
            </Link>
            <Link to="/admin/allocations" className="btn btn-sm btn-primary border-0">
              <Zap size={14} /> Run Allocation
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <KpiCard title="Total Orders" value={stats.totalOrders.toLocaleString()} icon={ClipboardList} color="navy" subtitle="From MySQL orders" />
        <KpiCard title="Pending Orders" value={stats.pendingOrders} icon={Clock} color="orange" subtitle="Awaiting allocation" />
        <KpiCard title="Available Tankers" value={`${stats.availableTankers}/${stats.totalTankers}`} icon={Truck} color="green" />
        <KpiCard title="Active Deliveries" value={stats.activeDeliveries} icon={Package} color="blue" subtitle={`${activeDeliveries.length} in workflow`} />
        <KpiCard title="Emergency Orders" value={stats.emergencyOrders} icon={AlertTriangle} color="red" subtitle="Immediate attention" />
        <KpiCard title="Forecasted Demand" value={stats.todaysDemand >= 1000 ? `${(stats.todaysDemand / 1000).toFixed(0)}K L` : `${stats.todaysDemand} L`} icon={Droplets} color="purple" subtitle="ML daily prediction" />
      </div>

      {/* Regional Operator Hubs Fleet Readiness */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Compass size={16} className="text-purple-600" />
            <h3 className="text-sm font-semibold text-gray-800">Regional Hubs · Available Tankers &amp; Drivers</h3>
          </div>
          <span className="text-xs text-gray-500 font-medium">{operatorHubs.length} Active Hub(s)</span>
        </div>
        <div className="card-body">
          {operatorHubs.length === 0 ? (
            <p className="text-xs text-gray-500 py-3">No operator hubs registered yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {operatorHubs.map(hub => (
                <div key={hub.id} className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-gray-900 truncate">{hub.zone} Hub</p>
                      <p className="text-[11px] text-gray-500 truncate">{hub.name}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 shrink-0">
                      {hub.pending_orders_count ?? 0} queued
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 text-xs">
                    <div className="flex items-center gap-1.5">
                      <Truck size={13} className="text-purple-600 shrink-0" />
                      <span>
                        <strong className="text-gray-900">{hub.available_tankers_count ?? 0}</strong>/{hub.active_tankers_count ?? 0} tankers
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Users size={13} className="text-emerald-600 shrink-0" />
                      <span>
                        <strong className="text-gray-900">{hub.available_drivers_count ?? 0}</strong>/{hub.active_drivers_count ?? 0} drivers
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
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
                <Line type="monotone" dataKey="actual" stroke="#0F172A" strokeWidth={2.5} dot={{ r: 2 }} name="Actual" connectNulls={false} />
                <Line type="monotone" dataKey="predicted" stroke="#2563EB" strokeWidth={2.5} strokeDasharray="5 5" dot={{ r: 2 }} name="Predicted" />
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
                {recentOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-xs text-gray-500">
                      No orders placed yet.
                    </td>
                  </tr>
                ) : (
                  recentOrders.map(order => (
                    <tr key={order.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="px-4 py-2.5 font-medium text-navy-700">{order.id}</td>
                      <td className="px-4 py-2.5 text-gray-600">{order.customerName}</td>
                      <td className="px-4 py-2.5 text-gray-600">{(order.quantity || 0).toLocaleString()} L</td>
                      <td className="px-4 py-2.5"><PriorityBadge priority={order.priority} /></td>
                      <td className="px-4 py-2.5"><StatusBadge status={order.status} /></td>
                    </tr>
                  ))
                )}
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
              {activeDeliveries.length === 0 ? (
                <p className="px-4 py-6 text-sm text-gray-500 text-center">No active deliveries</p>
              ) : (
                activeDeliveries.map(del => (
                  <div key={del.id} className="px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-navy-700">{del.id}</span>
                      <StatusBadge status={del.status} size="sm" />
                    </div>
                    <p className="text-xs text-gray-500 mt-1">{del.driverName} → {del.customerName}</p>
                    <p className="text-[10px] text-gray-400 mt-0.5">{(del.quantity || 0).toLocaleString()} L · {del.distance} km</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="card">
        <div className="card-header">
          <h3 className="text-sm font-semibold text-slate-800">Quick Command Actions</h3>
        </div>
        <div className="card-body">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            <Link to="/admin/orders" className="group flex items-center gap-3 p-3.5 rounded-xl border border-slate-200/90 hover:border-sky-300 hover:bg-sky-50/40 transition-all">
              <div className="p-2 rounded-lg bg-navy-50 text-navy-700 group-hover:bg-navy-800 group-hover:text-white transition-colors">
                <Plus size={17} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-800">New Order</span>
                <span className="block text-[10px] text-slate-400">Create &amp; pin request</span>
              </div>
            </Link>
            <Link to="/admin/allocations" className="group flex items-center gap-3 p-3.5 rounded-xl border border-slate-200/90 hover:border-sky-300 hover:bg-sky-50/40 transition-all">
              <div className="p-2 rounded-lg bg-sky-50 text-sky-700 group-hover:bg-sky-600 group-hover:text-white transition-colors">
                <Zap size={17} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-800">Run Allocation</span>
                <span className="block text-[10px] text-slate-400">OR-Tools dispatch</span>
              </div>
            </Link>
            <Link to="/admin/tracking" className="group flex items-center gap-3 p-3.5 rounded-xl border border-slate-200/90 hover:border-sky-300 hover:bg-sky-50/40 transition-all">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                <TrendingUp size={17} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-800">Delivery Pins</span>
                <span className="block text-[10px] text-slate-400">OpenStreetMap view</span>
              </div>
            </Link>
            <Link to="/admin/predictions" className="group flex items-center gap-3 p-3.5 rounded-xl border border-slate-200/90 hover:border-sky-300 hover:bg-sky-50/40 transition-all">
              <div className="p-2 rounded-lg bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                <TrendingUp size={17} />
              </div>
              <div className="min-w-0">
                <span className="block text-xs font-bold text-slate-800">Monthly Forecast</span>
                <span className="block text-[10px] text-slate-400">Next-month analysis</span>
              </div>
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
