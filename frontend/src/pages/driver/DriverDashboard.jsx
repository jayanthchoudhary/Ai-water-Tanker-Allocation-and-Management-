import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Package, Navigation, CheckSquare, Clock, Truck, MapPin, AlertCircle, RefreshCw } from 'lucide-react';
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2 flex-wrap">
            Welcome, {driverName.split(' ')[0]}
            {(driverData?.zone || user?.zone) && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                📍 {driverData?.zone || user?.zone} Hub
              </span>
            )}
          </h1>
          <p className="text-sm text-gray-500">
            Commercial Driver Portal · Operating in {driverData?.zone || user?.zone || 'Bangalore'} Zone
          </p>
        </div>
        <button
          onClick={fetchDriverDashboard}
          disabled={loading}
          className="btn btn-secondary btn-sm self-start sm:self-auto flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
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
                <InfoRow label="Water Quantity" value={`${todaysDelivery.quantity.toLocaleString()} L`} />
              </div>
              <div className="space-y-2">
                <InfoRow label="Tanker" value={`${todaysDelivery.tanker_id} (${todaysDelivery.tanker_vehicle})`} />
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
