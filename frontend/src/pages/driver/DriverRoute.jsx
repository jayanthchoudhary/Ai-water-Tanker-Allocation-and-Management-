import { useState, useEffect } from 'react';
import { MapPin, Navigation as NavIcon, Truck, Clock, RefreshCw } from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import driverApi from '../../services/driverApi';
import EmptyState from '../../components/common/EmptyState';

export default function DriverRoute() {
  const { user } = useAuth();
  const [activeDelivery, setActiveDelivery] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchRoute = async () => {
    setLoading(true);
    try {
      const res = await driverApi.getMe();
      if (res?.data?.active_delivery) {
        setActiveDelivery(res.data.active_delivery);
      } else {
        setActiveDelivery(null);
      }
    } catch (err) {
      console.warn('[DriverRoute] Failed to load route:', err);
      setActiveDelivery(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRoute();
  }, [user]);

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Route &amp; Map Navigation</h1>
        <div className="card p-8 text-center text-gray-400 text-sm">Loading active route...</div>
      </div>
    );
  }

  if (!activeDelivery) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Route &amp; Map Navigation</h1>
        <EmptyState
          title="No Active Delivery Route"
          message="You don't currently have an assigned delivery en route. Check your assignments once allocated."
          icon={NavIcon}
        />
      </div>
    );
  }

  const pickupAddress = activeDelivery.pickup?.address || 'Water Board Depot, Anna Salai';
  const destAddress = activeDelivery.destination?.address || 'Customer Delivery Address';

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Route &amp; Navigation</h1>
          <p className="text-sm text-gray-500">
            Dispatch guidance for delivery {activeDelivery.id} · Order {activeDelivery.order_id}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={activeDelivery.status} />
          <button
            onClick={fetchRoute}
            className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-500 cursor-pointer"
            title="Refresh Route"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <MapContainer
        markers={[
          { label: `Start: ${pickupAddress.split(',')[0]}`, active: false },
          { label: `Destination: ${destAddress.split(',')[0]}`, active: true },
        ]}
        height="400px"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-2 flex items-center gap-2">
            <MapPin size={15} className="text-emerald-500" /> Depot Pickup Location
          </h3>
          <p className="text-sm text-gray-700">{pickupAddress}</p>
          <p className="text-xs text-gray-400 mt-1">Water source station for loading</p>
        </div>
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-2 flex items-center gap-2">
            <MapPin size={15} className="text-red-500" /> Customer Destination
          </h3>
          <p className="text-sm text-gray-700">{destAddress}</p>
          <p className="text-xs text-navy-600 font-medium mt-1">
            Customer: {activeDelivery.customer_name} · {(activeDelivery.quantity || 10000).toLocaleString()} L Water
          </p>
        </div>
      </div>
    </div>
  );
}
