import { useState, useEffect } from 'react';
import { Truck, MapPin, Clock, User, AlertCircle } from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import Timeline from '../../components/common/Timeline';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../context/AuthContext';
import orderApi from '../../services/orderApi';
import { mapBackendOrder } from '../../utils/orderMapper';

export default function CustomerTrack() {
  const { user } = useAuth();
  const [activeOrder, setActiveOrder] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchActive = async () => {
      setLoading(true);
      try {
        const res = await orderApi.getAll();
        const raw = res?.data?.orders || (Array.isArray(res?.data) ? res.data : []);
        const mapped = raw.map(mapBackendOrder);
        // Find order in transit or allocated
        const active = mapped.find(o => ['in_transit', 'allocated', 'confirmed'].includes(o.status));
        setActiveOrder(active || null);
      } catch (err) {
        setActiveOrder(null);
      } finally {
        setLoading(false);
      }
    };
    fetchActive();
  }, [user]);

  if (!activeOrder) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Track Delivery</h1>
        <EmptyState title="No active delivery" message="You don't have any deliveries in transit right now." icon={Truck} />
      </div>
    );
  }

  const timelineSteps = [
    { label: 'Order Placed', time: new Date(activeOrder.requestDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), completed: true },
    { label: 'Tanker Allocated', time: 'Completed', completed: ['allocated', 'confirmed', 'in_transit', 'delivered'].includes(activeOrder.status) },
    { label: 'In Transit', time: activeOrder.status === 'in_transit' ? 'En Route' : 'Pending', completed: ['in_transit', 'delivered'].includes(activeOrder.status), active: activeOrder.status === 'in_transit' },
    { label: 'Delivered', time: 'Awaiting', completed: activeOrder.status === 'delivered' },
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-gray-900">Track Delivery</h1>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <MapContainer
            markers={[
              { label: activeOrder.tankerId || 'Tanker', active: true },
              { label: activeOrder.location?.area || 'Destination' },
            ]}
            height="450px"
          />
        </div>
        <div className="space-y-4">
          <div className="card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-navy-800">{activeOrder.id}</span>
              <StatusBadge status={activeOrder.status} />
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <Clock size={14} />
              <span>ETA: {activeOrder.estimatedETA || '25-35 mins'}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <MapPin size={14} />
              <span>{activeOrder.location?.address || 'Delivery Address'}</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-600">
              <Truck size={14} />
              <span>{activeOrder.quantity?.toLocaleString()} L Water Tanker</span>
            </div>
          </div>
          <div className="card p-4">
            <h3 className="text-sm font-semibold text-gray-800 mb-3">Live Progress</h3>
            <Timeline steps={timelineSteps} />
          </div>
        </div>
      </div>
    </div>
  );
}
