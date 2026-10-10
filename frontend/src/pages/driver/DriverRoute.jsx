import { MapPin, Navigation as NavIcon, Truck, Clock } from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { mockDeliveries, mockDrivers } from '../../data/mockData';
import EmptyState from '../../components/common/EmptyState';

export default function DriverRoute() {
  const { user } = useAuth();
  const driver = mockDrivers.find(d => d.id === user?.id) || mockDrivers[0];
  const activeDelivery = mockDeliveries.filter(d => d.driverId === driver.id).find(d => d.status !== 'delivered');

  if (!activeDelivery) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Route & Map</h1>
        <EmptyState title="No active route" message="You don't have an active delivery. Check your assignments." icon={NavIcon} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Route & Map</h1>
          <p className="text-sm text-gray-500">Navigation for {activeDelivery.id}</p>
        </div>
        <StatusBadge status={activeDelivery.status} />
      </div>

      <MapContainer
        markers={[
          { label: `Start: ${activeDelivery.pickup.address.split(',')[0]}`, active: false },
          { label: `Dest: ${activeDelivery.destination.address.split(',')[0]}`, active: true },
        ]}
        height="400px"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2"><MapPin size={14} className="text-green-500" /> Pickup Location</h3>
          <p className="text-sm text-gray-600">{activeDelivery.pickup.address}</p>
          {activeDelivery.pickup.time && <p className="text-xs text-gray-400 mt-1">Pickup: {new Date(activeDelivery.pickup.time).toLocaleTimeString('en-IN', { timeStyle: 'short' })}</p>}
        </div>
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2"><MapPin size={14} className="text-red-500" /> Destination</h3>
          <p className="text-sm text-gray-600">{activeDelivery.destination.address}</p>
          <p className="text-xs text-gray-400 mt-1">Customer: {activeDelivery.customerName}</p>
        </div>
      </div>

      <div className="card p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
          <div><p className="text-xs text-gray-500">Distance</p><p className="text-lg font-bold text-gray-900">{activeDelivery.distance} km</p></div>
          <div><p className="text-xs text-gray-500">Quantity</p><p className="text-lg font-bold text-gray-900">{activeDelivery.quantity.toLocaleString()} L</p></div>
          <div><p className="text-xs text-gray-500">Tanker</p><p className="text-lg font-bold text-navy-700">{activeDelivery.tankerId}</p></div>
          <div><p className="text-xs text-gray-500">Status</p><StatusBadge status={activeDelivery.status} /></div>
        </div>
      </div>
    </div>
  );
}
