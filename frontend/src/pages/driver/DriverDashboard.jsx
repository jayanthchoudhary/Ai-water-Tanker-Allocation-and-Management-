import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Package, Navigation, CheckSquare, Truck, MapPin, RefreshCw } from 'lucide-react';
import KpiCard from '../../components/common/KpiCard';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import driverApi from '../../services/driverApi';
import deliveryApi from '../../services/deliveryApi';

export default function DriverDashboard() {
  const { user } = useAuth();
  const [driverData, setDriverData] = useState(null);
  const [completedDeliveries, setCompletedDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchDriverDashboard = async () => {
    setLoading(true);
    try {
      const [meRes, deliveriesRes] = await Promise.allSettled([
        driverApi.getMe(),
        deliveryApi.getAll(),
      ]);

      if (meRes.status === 'fulfilled' && meRes.value?.data) {
        setDriverData(meRes.value.data);
      }

      if (deliveriesRes.status === 'fulfilled' && deliveriesRes.value?.data) {
        const raw = deliveriesRes.value.data.deliveries || (Array.isArray(deliveriesRes.value.data) ? deliveriesRes.value.data : []);
        setCompletedDeliveries(raw.filter(d => d.status === 'completed' || d.status === 'delivered'));
      }
    } catch (err) {
      console.warn('[DriverDashboard] Error fetching live data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDriverDashboard();
  }, [user]);

  const driverName = driverData?.name || user?.name || 'Driver';
  const todaysDelivery = driverData?.active_delivery || null;
  const assignedTanker = driverData?.assigned_tanker || 'None';
  const totalDeliveries = driverData?.total_deliveries ?? 0;
  const todayDeliveries = driverData?.today_deliveries ?? 0;
  const rating = driverData?.rating ?? 5.0;

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] p-6 text-white shadow-lg shadow-slate-900/10 border border-slate-800/80">
        <div className="pointer-events-none absolute -right-10 -top-10 w-44 h-44 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-extrabold text-white">Welcome, {driverName.split(' ')[0]}</h1>
              {(driverData?.zone || user?.zone) && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/[0.1] text-blue-200 border border-white/[0.15]">
                  {driverData?.zone || user?.zone} Hub
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-300 mt-1">
              Commercial Driver Portal · Operating in {driverData?.zone || user?.zone || 'Bangalore'} Zone
            </p>
          </div>
          <button
            onClick={fetchDriverDashboard}
            disabled={loading}
            className="btn btn-sm bg-white/10 hover:bg-white/15 text-white border border-white/15 self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard title="Today's Deliveries" value={todayDeliveries} icon={Package} color="navy" />
        <KpiCard title="Total Deliveries" value={totalDeliveries} icon={Truck} color="green" />
        <KpiCard title="Assigned Tanker" value={assignedTanker} icon={Truck} color="blue" />
        <KpiCard title="Rating" value={rating.toFixed(1)} icon={CheckSquare} color="orange" subtitle="out of 5.0" />
      </div>

      {/* Current Active Delivery */}
      {todaysDelivery ? (
        <div className="card border-navy-200 shadow-sm">
          <div className="card-header bg-navy-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Truck size={16} className="text-navy-600" />
              <h3 className="text-sm font-semibold text-navy-800">Current Assigned Delivery</h3>
            </div>
            <StatusBadge status={todaysDelivery.status} />
          </div>
          <div className="card-body">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <InfoRow label="Delivery ID" value={todaysDelivery.id} />
                <InfoRow label="Order Code" value={todaysDelivery.order_id} />
                <InfoRow label="Customer" value={todaysDelivery.customer_name} />
                <InfoRow label="Water Quantity" value={`${(todaysDelivery.quantity || 0).toLocaleString()} L`} />
              </div>
              <div className="space-y-2">
                <InfoRow label="Tanker" value={`${todaysDelivery.tanker_id} (${todaysDelivery.tanker_vehicle || 'Assigned'})`} />
                <InfoRow label="Est. Distance" value={`${todaysDelivery.distance} km`} />
                <div className="flex items-start gap-2 mt-2">
                  <MapPin size={14} className="text-navy-500 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="text-xs font-medium text-gray-700">Destination</p>
                    <p className="text-xs text-gray-500">{todaysDelivery.destination?.address || 'Customer Location'}</p>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-2 justify-center">
                <Link to="/driver/route" className="btn btn-primary w-full flex items-center justify-center gap-1.5 cursor-pointer">
                  <Navigation size={14} /> View Route &amp; Map
                </Link>
                <Link to="/driver/update-status" className="btn btn-secondary w-full flex items-center justify-center gap-1.5 cursor-pointer">
                  <CheckSquare size={14} /> Update Dispatch Status
                </Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="card p-6 border-dashed border-gray-200 text-center">
          <div className="inline-flex p-3 bg-gray-50 rounded-full mb-2">
            <Truck size={24} className="text-gray-400" />
          </div>
          <h3 className="text-sm font-semibold text-gray-800">No Active Deliveries Right Now</h3>
          <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
            You currently have no active tanker delivery. When an administrator runs intelligent allocation and assigns an order to you, it will appear here in real-time.
          </p>
        </div>
      )}

      {/* Recent Completed Deliveries */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Recent Completed Deliveries</h3>
          <Link to="/driver/history" className="text-xs text-navy-600 hover:text-navy-800 font-medium">View All →</Link>
        </div>
        <div className="overflow-x-auto">
          {completedDeliveries.length === 0 ? (
            <div className="py-8 text-center text-xs text-gray-400">
              No completed deliveries yet. Completed delivery trips will be tracked here.
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Delivery ID</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Customer</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Quantity</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Distance</th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {completedDeliveries.slice(0, 5).map(del => (
                  <tr key={del.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-2.5 font-medium text-navy-700">{del.id}</td>
                    <td className="px-4 py-2.5 text-gray-700">{del.customer_name || 'Customer'}</td>
                    <td className="px-4 py-2.5 text-gray-600">{(del.quantity || 10000).toLocaleString()} L</td>
                    <td className="px-4 py-2.5 text-gray-600">{del.distance || 0} km</td>
                    <td className="px-4 py-2.5"><StatusBadge status={del.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-center justify-between text-sm py-0.5">
      <span className="text-gray-500 text-xs">{label}</span>
      <span className="text-gray-800 text-xs font-semibold">{value}</span>
    </div>
  );
}
