import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Truck, MapPin, Clock, Navigation, RefreshCw, Radio,
  Phone, CheckCircle2, User, ShieldCheck,
} from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import Timeline from '../../components/common/Timeline';
import EmptyState from '../../components/common/EmptyState';
import LoadingState from '../../components/common/LoadingState';
import { useAuth } from '../../context/AuthContext';
import orderApi from '../../services/orderApi';
import { mapBackendOrder } from '../../utils/orderMapper';

const TRACK_STAGES = [
  { key: 'ordered', label: 'Ordered' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'on_the_way', label: 'On the way' },
  { key: 'arriving', label: 'Arriving' },
  { key: 'delivered', label: 'Delivered' },
];

function getStageIndex(orderStatus, deliveryStatus) {
  const del = deliveryStatus || orderStatus;
  if (orderStatus === 'delivered' || del === 'delivered') return 4;
  if (del === 'arrived') return 3;
  if (orderStatus === 'in_transit' || del === 'in_transit' || del === 'en_route_delivery') return 2;
  if (['allocated', 'confirmed', 'assigned', 'en_route_pickup'].includes(orderStatus) || ['assigned', 'en_route_pickup'].includes(del)) return 1;
  return 0;
}

function getHeadline(orderStatus, deliveryStatus, hasLiveGps, eta) {
  const del = deliveryStatus || orderStatus;
  if (orderStatus === 'delivered' || del === 'delivered') {
    return {
      title: 'Water Delivered Successfully',
      subtitle: 'Your tanker delivery has been completed at your pinned location.',
    };
  }
  if (del === 'arrived') {
    return {
      title: 'Driver Has Arrived Nearby',
      subtitle: 'Your water tanker has reached your pinned delivery drop-off.',
    };
  }
  if (orderStatus === 'in_transit' || del === 'in_transit' || del === 'en_route_delivery') {
    return {
      title: hasLiveGps ? 'Driver Is On The Way · Live GPS' : 'Driver Dispatched To Your Pin',
      subtitle: eta
        ? `Estimated arrival in ${eta}. Auto-refreshing every 5 seconds.`
        : 'Heading toward your delivery address.',
    };
  }
  if (['allocated', 'confirmed', 'assigned'].includes(orderStatus)) {
    return {
      title: hasLiveGps ? 'Assigned Tanker Live On Map' : 'Tanker & Driver Assigned',
      subtitle: hasLiveGps
        ? 'Your driver is sharing live GPS location.'
        : 'Waiting for driver to start live GPS trip sharing.',
    };
  }
  return {
    title: 'Finding Nearest Available Tanker',
    subtitle: 'Your delivery pin is locked on the map and queued for dispatch.',
  };
}

function formatRelativeTime(isoString) {
  if (!isoString) return null;
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return null;
  const diffSec = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function CustomerTrack() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchActive = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await orderApi.getAll();
      const raw = res?.data?.orders || (Array.isArray(res?.data) ? res.data : []);
      const mapped = raw.map(mapBackendOrder);
      setOrders(mapped);
      setSelectedOrderId(prev => {
        if (prev && mapped.some(o => o.id === prev)) return prev;
        const preferred =
          mapped.find(o => ['in_transit', 'allocated', 'confirmed'].includes(o.status)) ||
          mapped.find(o => o.status === 'pending') ||
          mapped[0];
        return preferred?.id || null;
      });
    } catch {
      if (!silent) setOrders([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchActive(false);
    const id = setInterval(() => fetchActive(true), 5000);
    return () => clearInterval(id);
  }, [user, fetchActive]);

  const activeOrder = useMemo(() => {
    if (!orders.length) return null;
    return orders.find(o => o.id === selectedOrderId) || orders[0];
  }, [orders, selectedOrderId]);

  const { mapMarkers, mapRoutes } = useMemo(() => {
    if (!activeOrder) return { mapMarkers: [], mapRoutes: [] };
    const markers = [];
    const routes = [];

    const liveLat = activeOrder.driverCoords?.lat ?? activeOrder.tankerCoords?.lat;
    const liveLng = activeOrder.driverCoords?.lon ?? activeOrder.tankerCoords?.lon;

    // Live Driver / Tanker GPS Beacon (only rendered when driver is actively sharing GPS)
    if (activeOrder.hasLiveGps && liveLat && liveLng) {
      const lastSync = formatRelativeTime(activeOrder.lastGpsUpdate);
      markers.push({
        id: 'assigned-driver-live',
        type: 'driver',
        lat: liveLat,
        lng: liveLng,
        label: `${activeOrder.driverName || 'Driver'} · ${activeOrder.estimatedETA || 'Live'}`,
        title: `${activeOrder.driverName || 'Driver'} (${activeOrder.tankerVehicle || activeOrder.tankerId || 'Tanker'})`,
        subtitle: lastSync ? `Live GPS · Updated ${lastSync}` : 'Live GPS Active',
        active: true,
        hasLiveGps: true,
        details: {
          Status: (activeOrder.deliveryStatus || activeOrder.status || '').replace(/_/g, ' '),
          ETA: activeOrder.estimatedETA || 'Calculating',
          Remaining: activeOrder.estimatedDistanceKm != null ? `${activeOrder.estimatedDistanceKm} km` : '—',
          Vehicle: activeOrder.tankerVehicle || activeOrder.tankerId || 'Assigned',
        },
      });
    }

    // Exact Customer Delivery Pin
    if (activeOrder.location?.lat && activeOrder.location?.lng) {
      markers.push({
        id: 'customer-dest',
        type: activeOrder.isEmergency ? 'emergency' : 'customer',
        lat: activeOrder.location.lat,
        lng: activeOrder.location.lng,
        label: activeOrder.location.area || 'Your Delivery Pin',
        title: `${activeOrder.id} · Exact Delivery Pin`,
        subtitle: activeOrder.location.address,
        openPopup: !activeOrder.hasLiveGps,
        details: {
          Quantity: `${(activeOrder.quantity || 0).toLocaleString()} L`,
          Priority: activeOrder.priority,
          Coordinates: `${Number(activeOrder.location.lat).toFixed(5)}, ${Number(activeOrder.location.lng).toFixed(5)}`,
        },
      });
    }

    // Live Road Route Polyline from driver's current GPS to customer's exact pin
    if (activeOrder.hasLiveGps && Array.isArray(activeOrder.routeGeometry) && activeOrder.routeGeometry.length >= 2) {
      routes.push({
        id: `order-route-${activeOrder.id}`,
        coordinates: activeOrder.routeGeometry,
        color: '#2563eb',
        label: `${activeOrder.driverName || activeOrder.tankerId || 'Driver'} → Your Pin`,
        distanceKm: activeOrder.estimatedDistanceKm,
        travelMin: activeOrder.estimatedETA,
        status: activeOrder.deliveryStatus || activeOrder.status,
        active: true,
      });
    }

    return { mapMarkers: markers, mapRoutes: routes };
  }, [activeOrder]);

  if (loading && !activeOrder) {
    return <LoadingState message="Loading live delivery tracker..." />;
  }

  if (!activeOrder) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Track Delivery</h1>
        <EmptyState title="No active delivery" message="You don't have any deliveries allocated or in transit right now." icon={Truck} />
      </div>
    );
  }

  const delStatus = activeOrder.deliveryStatus || activeOrder.status;
  const stageIdx = getStageIndex(activeOrder.status, activeOrder.deliveryStatus);
  const headline = getHeadline(activeOrder.status, activeOrder.deliveryStatus, activeOrder.hasLiveGps, activeOrder.estimatedETA);
  const gpsUpdatedAgo = formatRelativeTime(activeOrder.lastGpsUpdate);

  const timelineItems = [
    {
      status: 'Order Placed',
      time: new Date(activeOrder.requestDate).toLocaleString('en-IN'),
      note: `${activeOrder.quantity?.toLocaleString()} L requested`,
    },
    ...(['allocated', 'confirmed', 'in_transit', 'delivered'].includes(activeOrder.status)
      ? [{
          status: 'Tanker & Driver Assigned',
          time: activeOrder.tankerVehicle || activeOrder.tankerId || 'Assigned',
          note: `${activeOrder.driverName || 'Driver assigned'}${activeOrder.operatorName ? ` · ${activeOrder.operatorName}` : ''}`,
        }]
      : []),
    ...(['in_transit', 'en_route_delivery', 'arrived', 'delivered'].includes(delStatus) || activeOrder.status === 'in_transit'
      ? [{
          status: activeOrder.hasLiveGps ? 'Live GPS Sharing Active' : 'En Route to Pin',
          time: activeOrder.estimatedETA || 'En Route',
          note: activeOrder.estimatedDistanceKm != null ? `${activeOrder.estimatedDistanceKm} km remaining` : 'Road route active',
        }]
      : []),
    ...(activeOrder.status === 'delivered'
      ? [{ status: 'Delivered', time: 'Completed', note: 'Water delivered to your pin' }]
      : []),
  ];

  return (
    <div className="space-y-4">
      {/* Zomato-Style Live Status & ETA Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] p-5 text-white shadow-md shadow-slate-900/15 border border-slate-800/80 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-200 border border-blue-400/30">
                {activeOrder.id}
              </span>
              {activeOrder.hasLiveGps ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  <Radio size={11} className="animate-pulse" />
                  Live GPS {gpsUpdatedAgo ? `· ${gpsUpdatedAgo}` : 'Active'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-slate-300 border border-white/15">
                  <Radio size={11} />
                  Awaiting Driver GPS
                </span>
              )}
              {activeOrder.isEmergency && (
                <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-500/25 text-red-200 border border-red-400/30">
                  Emergency
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">{headline.title}</h1>
            <p className="text-xs sm:text-sm text-slate-300">{headline.subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-center min-w-[110px]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">Arriving In</p>
              <p className="text-lg font-extrabold text-emerald-300">
                {activeOrder.status === 'delivered' ? 'Arrived' : (activeOrder.estimatedETA || '—')}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 text-center min-w-[100px]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">Distance</p>
              <p className="text-lg font-extrabold text-white">
                {activeOrder.estimatedDistanceKm != null ? `${activeOrder.estimatedDistanceKm} km` : '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => fetchActive(false)}
              disabled={refreshing}
              className="btn btn-sm bg-white/15 hover:bg-white/25 text-white border border-white/20 cursor-pointer"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>

        {/* 5-Stage Zomato-style Horizontal Progress Stepper */}
        <div className="grid grid-cols-5 gap-2 pt-1">
          {TRACK_STAGES.map((stage, idx) => {
            const done = idx <= stageIdx;
            const current = idx === stageIdx;
            return (
              <div key={stage.key} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full transition-all ${
                    done
                      ? current
                        ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                        : 'bg-blue-400'
                      : 'bg-slate-700'
                  }`}
                />
                <div className="flex items-center gap-1 text-[11px] font-semibold">
                  {done && <CheckCircle2 size={11} className={current ? 'text-emerald-300 shrink-0' : 'text-blue-300 shrink-0'} />}
                  <span className={`truncate ${done ? 'text-white' : 'text-slate-400'}`}>{stage.label}</span>
                </div>
              </div>
            );
          })}
        </div>

        {orders.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pt-1">
            <span className="text-[11px] text-slate-400 font-medium shrink-0">Orders:</span>
            {orders.slice(0, 6).map(o => (
              <button
                key={o.id}
                type="button"
                onClick={() => setSelectedOrderId(o.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors shrink-0 ${
                  o.id === activeOrder.id
                    ? 'bg-blue-500 text-white'
                    : 'bg-white/10 text-slate-300 hover:bg-white/20'
                }`}
              >
                {o.id} · {o.status.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Live Map + Driver & Timeline Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <MapContainer markers={mapMarkers} routes={mapRoutes} zoom={15} height="490px" />
        </div>

        <div className="space-y-4">
          {/* Driver Partner Card */}
          <div className="card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900">Your Delivery Partner</h3>
              <StatusBadge status={delStatus} />
            </div>

            {activeOrder.driverName ? (
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-navy-700 text-white flex items-center justify-center shrink-0">
                    <User size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-900 truncate">{activeOrder.driverName}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {activeOrder.tankerVehicle || activeOrder.tankerId || 'Assigned Tanker'}
                      {activeOrder.zone ? ` · ${activeOrder.zone}` : ''}
                    </p>
                  </div>
                </div>
                {activeOrder.driverPhone && (
                  <a
                    href={`tel:${activeOrder.driverPhone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 transition-colors"
                  >
                    <Phone size={13} /> Call
                  </a>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-gray-600">
                A tanker and driver will appear here as soon as dispatch assigns your order.
              </div>
            )}

            <div className="space-y-2 text-xs text-gray-600 pt-1">
              <div className="flex items-center gap-2">
                <Clock size={14} className="text-navy-500 shrink-0" />
                <span>ETA: <strong className="text-gray-900">{activeOrder.estimatedETA || 'Calculating'}</strong></span>
              </div>
              {activeOrder.estimatedDistanceKm != null && (
                <div className="flex items-center gap-2">
                  <Navigation size={14} className="text-navy-500 shrink-0" />
                  <span>Road Distance: <strong className="text-gray-900">{activeOrder.estimatedDistanceKm} km</strong></span>
                </div>
              )}
              <div className="flex items-start gap-2">
                <MapPin size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                <span>{activeOrder.location?.address || 'Delivery Address'}</span>
              </div>
              <div className="flex items-center gap-2">
                <Truck size={14} className="text-navy-500 shrink-0" />
                <span>Quantity: <strong className="text-gray-900">{activeOrder.quantity?.toLocaleString()} L</strong></span>
              </div>
              {activeOrder.operatorName && (
                <div className="flex items-center gap-2">
                  <ShieldCheck size={14} className="text-blue-600 shrink-0" />
                  <span>Managed by Operator: <strong className="text-gray-900">{activeOrder.operatorName}</strong></span>
                </div>
              )}
            </div>

            {activeOrder.hasLiveGps ? (
              <div className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  Live Driver GPS Active
                </span>
                <span className="text-emerald-700">{gpsUpdatedAgo ? `Updated ${gpsUpdatedAgo}` : 'Synced'}</span>
              </div>
            ) : (
              <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-200 px-3 py-2 rounded-lg">
                Pinned exact delivery address ({Number(activeOrder.location?.lat || 0).toFixed(5)}, {Number(activeOrder.location?.lng || 0).toFixed(5)}). Live moving driver beacon appears automatically once your driver turns on Live GPS.
              </div>
            )}
          </div>

          {/* Live Progress Timeline */}
          <div className="card p-4">
            <h3 className="text-sm font-semibold text-gray-800 mb-3">Delivery Timeline</h3>
            <Timeline items={timelineItems} />
          </div>
        </div>
      </div>
    </div>
  );
}
