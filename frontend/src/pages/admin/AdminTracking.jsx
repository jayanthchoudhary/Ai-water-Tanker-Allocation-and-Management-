import { useState } from 'react';
import { MapPin, Truck, Navigation, Clock, RefreshCw } from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import { mockDeliveries, mockTankers } from '../../data/mockData';

export default function AdminTracking() {
  const [selectedDelivery, setSelectedDelivery] = useState(null);

  const activeDeliveries = mockDeliveries.filter(d => ['in_transit', 'assigned', 'picked_up'].includes(d.status));
  const activeTankers = mockTankers.filter(t => ['in_transit', 'assigned'].includes(t.status));

  const markers = activeTankers.map(t => ({
    label: t.id,
    lat: t.location.lat,
    lng: t.location.lng,
    active: t.status === 'in_transit',
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Live Tracking</h1>
          <p className="text-sm text-gray-500">{activeTankers.length} active tankers · {activeDeliveries.length} deliveries in progress</p>
        </div>
        <button className="btn btn-secondary btn-sm">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Map */}
        <div className="lg:col-span-3">
          <MapContainer markers={markers} height="520px">
            {selectedDelivery && (
              <div className="m-3 p-4 bg-white/95 backdrop-blur rounded-lg shadow-lg border border-gray-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold text-navy-800">{selectedDelivery.id}</span>
                  <StatusBadge status={selectedDelivery.status} size="sm" />
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div><span className="text-gray-500">Driver:</span> <span className="font-medium">{selectedDelivery.driverName}</span></div>
                  <div><span className="text-gray-500">Tanker:</span> <span className="font-medium">{selectedDelivery.tankerId}</span></div>
                  <div><span className="text-gray-500">Distance:</span> <span className="font-medium">{selectedDelivery.distance} km</span></div>
                  <div><span className="text-gray-500">Customer:</span> <span className="font-medium">{selectedDelivery.customerName}</span></div>
                </div>
              </div>
            )}
          </MapContainer>
        </div>

        {/* Sidebar */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-gray-800">Active Deliveries</h3>
          <div className="space-y-2 max-h-[480px] overflow-y-auto">
            {activeDeliveries.map(del => (
              <div
                key={del.id}
                onClick={() => setSelectedDelivery(del)}
                className={`card p-3 cursor-pointer transition-all hover:shadow-md ${selectedDelivery?.id === del.id ? 'ring-2 ring-navy-400 bg-navy-50' : ''}`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-navy-700">{del.id}</span>
                  <StatusBadge status={del.status} size="sm" />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs text-gray-600">
                    <Truck size={12} className="text-navy-400" />
                    <span>{del.tankerId} · {del.driverName}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-600">
                    <Navigation size={12} className="text-navy-400" />
                    <span className="truncate">{del.destination.address}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-600">
                    <MapPin size={12} className="text-navy-400" />
                    <span>{del.distance} km</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-gray-600">
                    <Clock size={12} className="text-navy-400" />
                    <span>{del.quantity.toLocaleString()} L</span>
                  </div>
                </div>
              </div>
            ))}
            {activeDeliveries.length === 0 && (
              <div className="text-center py-8 text-gray-500 text-sm">No active deliveries</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
