import { Link } from 'react-router-dom';
import { Package, Navigation, CheckSquare, Clock, Truck, MapPin } from 'lucide-react';
import KpiCard from '../../components/common/KpiCard';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { mockDeliveries, mockDrivers } from '../../data/mockData';

export default function DriverDashboard() {
  const { user } = useAuth();
  const driver = mockDrivers.find(d => d.id === user?.id) || mockDrivers[0];
  const myDeliveries = mockDeliveries.filter(d => d.driverId === driver.id);
  const todaysDelivery = myDeliveries.find(d => d.status !== 'delivered');
  const completed = myDeliveries.filter(d => d.status === 'delivered');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Welcome, {driver.name.split(' ')[0]}</h1>
        <p className="text-sm text-gray-500">Your delivery dashboard · {new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard title="Today's Deliveries" value={driver.todayDeliveries} icon={Package} color="navy" />
        <KpiCard title="Total Deliveries" value={driver.totalDeliveries} icon={Truck} color="green" />
        <KpiCard title="Assigned Tanker" value={driver.assignedTanker || 'None'} icon={Truck} color="blue" />
        <KpiCard title="Rating" value={driver.rating} icon={CheckSquare} color="orange" subtitle="out of 5.0" />
      </div>

      {/* Current Delivery */}
      {todaysDelivery && (
        <div className="card border-navy-200">
          <div className="card-header bg-navy-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Truck size={16} className="text-navy-600" />
              <h3 className="text-sm font-semibold text-navy-800">Current Delivery</h3>
            </div>
            <StatusBadge status={todaysDelivery.status} />
          </div>
          <div className="card-body">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <InfoRow label="Delivery ID" value={todaysDelivery.id} />
                <InfoRow label="Order" value={todaysDelivery.orderId} />
                <InfoRow label="Customer" value={todaysDelivery.customerName} />
                <InfoRow label="Quantity" value={`${todaysDelivery.quantity.toLocaleString()} L`} />
              </div>
              <div className="space-y-2">
                <InfoRow label="Tanker" value={todaysDelivery.tankerId} />
                <InfoRow label="Distance" value={`${todaysDelivery.distance} km`} />
                <div className="flex items-start gap-2 mt-2">
                  <MapPin size={14} className="text-navy-500 mt-0.5" />
                  <div>
                    <p className="text-xs font-medium text-gray-700">Destination</p>
                    <p className="text-xs text-gray-500">{todaysDelivery.destination.address}</p>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Link to="/driver/route" className="btn btn-primary w-full"><Navigation size={14} /> View Route</Link>
                <Link to="/driver/update-status" className="btn btn-secondary w-full"><CheckSquare size={14} /> Update Status</Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recent Completed */}
      <div className="card">
        <div className="card-header flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-800">Recent Completed Deliveries</h3>
          <Link to="/driver/history" className="text-xs text-navy-600 font-medium">View All →</Link>
        </div>
        <div className="overflow-x-auto">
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
              {completed.slice(0, 3).map(del => (
                <tr key={del.id} className="border-b border-gray-50">
                  <td className="px-4 py-2.5 font-medium text-navy-700">{del.id}</td>
                  <td className="px-4 py-2.5">{del.customerName}</td>
                  <td className="px-4 py-2.5">{del.quantity.toLocaleString()} L</td>
                  <td className="px-4 py-2.5">{del.distance} km</td>
                  <td className="px-4 py-2.5"><StatusBadge status={del.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return <div className="flex items-center justify-between text-sm"><span className="text-gray-500 text-xs">{label}</span><span className="text-gray-800 text-xs font-medium">{value}</span></div>;
}
