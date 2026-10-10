import { Truck, MapPin, Clock, User } from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import Timeline from '../../components/common/Timeline';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../context/AuthContext';
import { mockOrders, mockDeliveries } from '../../data/mockData';

export default function CustomerTrack() {
  const { user } = useAuth();
  const myOrders = mockOrders.filter(o => o.customerId === user?.id);
  const activeOrder = myOrders.find(o => o.status === 'in_transit');
  const activeDelivery = activeOrder ? mockDeliveries.find(d => d.orderId === activeOrder.id) : null;

  if (!activeDelivery) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Track Delivery</h1>
        <EmptyState title="No active delivery" message="You don't have any deliveries in transit right now." icon={Truck} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-gray-900">Track Delivery</h1>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <MapContainer
            markers={[
              { label: activeDelivery.tankerId, active: true },
              { label: 'Destination' },
            ]}
            height="450px"
          />
        </div>
        <div className="space-y-4">
          <div className="card p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-navy-700">{activeDelivery.id}</span>
              <StatusBadge status={activeDelivery.status} />
            </div>
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm"><Truck size={14} className="text-navy-400" /><span className="text-gray-600">Tanker: <strong>{activeDelivery.tankerId}</strong></span></div>
              <div className="flex items-center gap-2 text-sm"><User size={14} className="text-navy-400" /><span className="text-gray-600">Driver: <strong>{activeDelivery.driverName}</strong></span></div>
              <div className="flex items-center gap-2 text-sm"><MapPin size={14} className="text-navy-400" /><span className="text-gray-600 text-xs">{activeDelivery.destination.address}</span></div>
              <div className="flex items-center gap-2 text-sm"><Clock size={14} className="text-navy-400" /><span className="text-gray-600">{activeDelivery.distance} km · {activeDelivery.quantity.toLocaleString()} L</span></div>
            </div>
          </div>
          <div className="card p-4">
            <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">Delivery Progress</h4>
            <Timeline items={activeDelivery.timeline} />
          </div>
        </div>
      </div>
    </div>
  );
}
