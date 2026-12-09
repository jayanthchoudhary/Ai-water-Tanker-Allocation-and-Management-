import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Radio, RefreshCw, MapPin, Truck, User, Clock, Phone, Navigation,
} from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import LoadingState from '../../components/common/LoadingState';
import operatorApi from '../../services/operatorApi';
import deliveryApi from '../../services/deliveryApi';

const ROUTE_COLORS = ['#2563eb', '#059669', '#7c3aed', '#d97706', '#0891b2'];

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

export default function OperatorTracking() {
  const [hubData, setHubData] = useState(null);
  const [activeDeliveries, setActiveDeliveries] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchHubTracking = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [hubRes, delRes] = await Promise.allSettled([
        operatorApi.getMyHub(),
        deliveryApi.getActive(),
      ]);

      const hub = hubRes.status === 'fulfilled' ? (hubRes.value?.data || null) : null;
      const deliveries = delRes.status === 'fulfilled' && Array.isArray(delRes.value?.data) ? delRes.value.data : [];

      setHubData(hub);
      setActiveDeliveries(deliveries);
      setLastUpdated(new Date());

      const hubOrders = hub?.orders || [];
      setSelectedOrderId(prev => {
        if (prev && hubOrders.some(o => o.id === prev)) return prev;
        const preferred = hubOrders.find(o => o.allocation?.has_live_gps) || hubOrders.find(o => o.allocation) || hubOrders[0];
        return preferred?.id || null;
      });
    } catch (err) {
      console.warn('[OperatorTracking] Failed to fetch hub tracking:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHubTracking(false);
  }, [fetchHubTracking]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const id = setInterval(() => fetchHubTracking(true), 5000);
    return () => clearInterval(id);
  }, [autoRefresh, fetchHubTracking]);

  const hubOrders = useMemo(
    () => (hubData?.orders || []).filter(o => !['delivered', 'cancelled'].includes(o.status)),
    [hubData]
  );
  const hubDrivers = useMemo(() => hubData?.drivers || [], [hubData]);
  const operatorInfo = hubData?.operator || {};

  const { markers, routes, liveDriverCount, focusedOrder, focusedDelivery } = useMemo(() => {
    const markerList = [];
    const routeList = [];
    const placedDriverIds = new Set();
    const deliveryByOrderId = new Map();

    activeDeliveries.forEach((del) => {
      if (del.raw_order_id) deliveryByOrderId.set(del.raw_order_id, del);
      if (del.order_id) deliveryByOrderId.set(del.order_id, del);
    });

    // 1. Live Driver GPS Beacons across hub active deliveries
    activeDeliveries.forEach((del) => {
      if (!del.has_live_gps) return;
      const lat = del.driver_coords?.lat ?? del.tanker_coords?.lat;
      const lng = del.driver_coords?.lon ?? del.tanker_coords?.lon;
      if (lat && lng) {
        if (del.driver_id) placedDriverIds.add(del.driver_id);
        const syncAgo = formatRelativeTime(del.gps_updated_at);
        markerList.push({
          id: `op-live-del-${del.id}`,
          type: 'driver',
          lat,
          lng,
          label: `${del.driver_name || 'Driver'} · ${del.estimated_travel_min ?? '?'} min`,
          title: `${del.driver_name || 'Driver'} (${del.tanker_vehicle || del.tanker_id})`,
          subtitle: syncAgo ? `Live GPS · ${syncAgo}` : 'Live GPS Active',
          active: true,
          hasLiveGps: true,
          openPopup: del.raw_order_id === selectedOrderId,
          details: {
            Customer: del.customer_name,
            Remaining: del.distance != null ? `${del.distance} km` : '—',
            ETA: del.estimated_travel_min != null ? `${del.estimated_travel_min} min` : '—',
            Status: (del.status || '').replace(/_/g, ' '),
          },
        });
      }
    });

    // 2. Any other Hub Drivers actively broadcasting GPS (even before delivery dispatch starts)
    hubDrivers.forEach((d) => {
      if (!d.has_live_gps || placedDriverIds.has(d.id)) return;
      if (d.current_latitude && d.current_longitude) {
        placedDriverIds.add(d.id);
        const syncAgo = formatRelativeTime(d.last_gps_update);
        markerList.push({
          id: `op-driver-${d.id}`,
          type: 'driver',
          lat: d.current_latitude,
          lng: d.current_longitude,
          label: `${d.name} · GPS`,
          title: d.name,
          subtitle: syncAgo ? `Live GPS · ${syncAgo}` : 'Live GPS Active',
          active: true,
          hasLiveGps: true,
          details: {
            Status: (d.availability_status || '').replace(/_/g, ' '),
            Zone: d.zone || operatorInfo.zone || 'Hub',
            Phone: d.phone || '—',
          },
        });
      }
    });

    // 3. Hub Customer Delivery Pins + Live OSRM Road Routes
    hubOrders.forEach((ord, idx) => {
      const alloc = ord.allocation;
      const linkedDel = deliveryByOrderId.get(ord.id) || deliveryByOrderId.get(ord.order_code);
      const lat = ord.delivery_location?.latitude ?? linkedDel?.destination?.lat;
      const lng = ord.delivery_location?.longitude ?? linkedDel?.destination?.lon;
      const address = ord.delivery_location?.address || linkedDel?.destination?.address || ord.zone || 'Customer Pin';
      const area = ord.delivery_location?.area || ord.zone || ord.customer_name;

      if (lat && lng) {
        markerList.push({
          id: `op-order-${ord.id}`,
          type: ord.priority === 'emergency' ? 'emergency' : 'customer',
          lat,
          lng,
          label: `${ord.order_code || `ORD-${ord.id}`} · ${area}`,
          title: `${ord.order_code || `ORD-${ord.id}`} · ${ord.customer_name || 'Customer'}`,
          subtitle: address,
          openPopup: ord.id === selectedOrderId && !(alloc?.has_live_gps || linkedDel?.has_live_gps),
          details: {
            Quantity: `${(ord.volume_litres || 0).toLocaleString()} L`,
            Driver: linkedDel?.driver_name || alloc?.driver_name || 'Unassigned',
            Status: (linkedDel?.status || alloc?.delivery_status || ord.status || '').replace(/_/g, ' '),
          },
        });
      }

      // Live OSRM polyline from driver's current GPS to customer pin
      const hasLive = Boolean(linkedDel?.has_live_gps || alloc?.has_live_gps);
      const geometry = (linkedDel?.route_geometry?.length >= 2 ? linkedDel.route_geometry : alloc?.route_geometry);
      if (hasLive && Array.isArray(geometry) && geometry.length >= 2) {
        routeList.push({
          id: `op-rt-${ord.id}`,
          coordinates: geometry,
          color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
          label: `${linkedDel?.driver_name || alloc?.driver_name || 'Driver'} → ${area}`,
          distanceKm: linkedDel?.distance ?? alloc?.estimated_distance_km,
          travelMin: linkedDel?.estimated_travel_min ?? alloc?.estimated_travel_min,
          status: linkedDel?.status || alloc?.delivery_status || ord.status,
          active: ord.id === selectedOrderId,
        });
      }
    });

    const currentOrder = hubOrders.find(o => o.id === selectedOrderId) || hubOrders[0] || null;
    const currentDel = currentOrder ? (deliveryByOrderId.get(currentOrder.id) || deliveryByOrderId.get(currentOrder.order_code)) : null;

    return {
      markers: markerList,
      routes: routeList,
      liveDriverCount: placedDriverIds.size,
      focusedOrder: currentOrder,
      focusedDelivery: currentDel,
    };
  }, [activeDeliveries, hubDrivers, hubOrders, operatorInfo.zone, selectedOrderId]);

  if (loading && !hubData) {
    return <LoadingState message="Loading regional hub live tracking..." />;
  }

  const focusedAlloc = focusedOrder?.allocation;
  const focusedHasLive = Boolean(focusedDelivery?.has_live_gps || focusedAlloc?.has_live_gps);
  const focusedDriverName = focusedDelivery?.driver_name || focusedAlloc?.driver_name;
  const focusedDriverPhone = focusedDelivery?.driver_phone || focusedAlloc?.driver_phone;
  const focusedVehicle = focusedDelivery?.tanker_vehicle || focusedAlloc?.tanker_vehicle;
  const focusedDist = focusedDelivery?.distance ?? focusedAlloc?.estimated_distance_km;
  const focusedEta = focusedDelivery?.estimated_travel_min ?? focusedAlloc?.estimated_travel_min;
  const focusedSync = formatRelativeTime(focusedDelivery?.gps_updated_at || focusedAlloc?.last_gps_update);

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] p-5 text-white shadow-md shadow-slate-900/10 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">
            Hub Live Driver Tracking · {operatorInfo.zone || 'Regional Hub'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
            {hubOrders.length} active hub order(s) ·{' '}
            {liveDriverCount > 0
              ? `${liveDriverCount} hub driver(s) sharing live GPS`
              : 'Waiting for hub drivers to enable live GPS sharing'}
            {lastUpdated ? ` · Synced ${lastUpdated.toLocaleTimeString()}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAutoRefresh(v => !v)}
            className={`btn btn-sm cursor-pointer border ${autoRefresh ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' : 'bg-white/10 text-white border-white/15'}`}
          >
            <Radio size={13} className={autoRefresh ? 'animate-pulse' : ''} />
            {autoRefresh ? 'Live Polling (5s)' : 'Polling Paused'}
          </button>
          <button
            type="button"
            onClick={() => fetchHubTracking(false)}
            disabled={loading}
            className="btn btn-sm btn-primary border-0 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Live Hub Map */}
        <div className="lg:col-span-3">
          <MapContainer markers={markers} routes={routes} zoom={14} height="540px">
            {focusedOrder && (
              <div className="m-3 p-4 bg-white/95 backdrop-blur rounded-xl shadow-lg border border-gray-200">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-navy-800">
                      {focusedOrder.order_code || `ORD-${focusedOrder.id}`} · {focusedOrder.customer_name || 'Customer'}
                    </span>
                    {focusedHasLive ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                        <Radio size={10} className="animate-pulse" />
                        Live GPS {focusedSync || 'Active'}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                        Awaiting Driver GPS
                      </span>
                    )}
                  </div>
                  <StatusBadge status={focusedDelivery?.status || focusedAlloc?.delivery_status || focusedOrder.status} size="sm" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-gray-500">Driver:</span>{' '}
                    <span className="font-semibold text-gray-900">{focusedDriverName || 'Unassigned'}</span>
                    {focusedDriverPhone && (
                      <a
                        href={`tel:${focusedDriverPhone}`}
                        className="ml-2 inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                      >
                        <Phone size={11} /> Call
                      </a>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500">Tanker:</span>{' '}
                    <span className="font-semibold text-gray-900">{focusedVehicle || 'Pending'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500">Remaining / ETA:</span>{' '}
                    <span className="font-semibold text-gray-900">
                      {focusedDist != null ? `${focusedDist} km · ${focusedEta ?? '—'} min` : '—'}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-gray-500">Destination:</span>{' '}
                    <span className="font-medium text-gray-800">{focusedOrder.delivery_location?.address || focusedOrder.zone}</span>
                  </div>
                </div>
              </div>
            )}
          </MapContainer>
        </div>

        {/* Hub Drivers & Orders Sidebar */}
        <div className="space-y-4">
          <div className="card p-3 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Hub Drivers ({hubDrivers.length})
            </h3>
            <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
              {hubDrivers.map(d => (
                <div key={d.id} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{d.name}</p>
                    <p className="text-[11px] text-gray-500 truncate">
                      {d.is_online ? 'Online' : 'Offline'} · {d.has_live_gps
                        ? `GPS ${formatRelativeTime(d.last_gps_update) || 'Active'}`
                        : 'GPS Off'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      d.is_online ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                    }`}>
                      {d.is_online ? '● ONLINE' : 'OFFLINE'}
                    </span>
                    {d.phone && (
                      <a href={`tel:${d.phone}`} className="p-1 rounded bg-white border border-gray-200 text-emerald-700 hover:bg-emerald-50" title={`Call ${d.name}`}>
                        <Phone size={12} />
                      </a>
                    )}
                  </div>
                </div>
              ))}
              {hubDrivers.length === 0 && (
                <p className="text-xs text-gray-500 py-2">No drivers assigned to this hub yet.</p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Active Hub Deliveries ({hubOrders.length})
            </h3>
            <div className="space-y-2 max-h-[300px] overflow-y-auto">
              {hubOrders.map(ord => {
                const alloc = ord.allocation;
                const hasLive = Boolean(alloc?.has_live_gps);
                const isSelected = ord.id === selectedOrderId;
                return (
                  <div
                    key={ord.id}
                    onClick={() => setSelectedOrderId(ord.id)}
                    className={`card p-3 cursor-pointer transition-all hover:shadow-md ${isSelected ? 'ring-2 ring-navy-500 bg-navy-50/70' : ''}`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-navy-700">
                          {ord.order_code || `ORD-${ord.id}`}
                        </span>
                        {hasLive && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-bold">
                            ● LIVE
                          </span>
                        )}
                      </div>
                      <StatusBadge status={alloc?.delivery_status || ord.status} size="sm" />
                    </div>
                    <div className="space-y-1 text-xs text-gray-600">
                      <div className="flex items-center gap-1.5 font-medium text-gray-800">
                        <MapPin size={12} className="text-emerald-600 shrink-0" />
                        <span className="truncate">{ord.delivery_location?.area || ord.zone || ord.customer_name}</span>
                      </div>
                      {alloc?.driver_name && (
                        <div className="flex items-center gap-1.5">
                          <User size={12} className="text-blue-600 shrink-0" />
                          <span className="truncate">{alloc.driver_name}</span>
                        </div>
                      )}
                      {alloc?.estimated_distance_km != null && (
                        <div className="flex items-center gap-1.5">
                          <Clock size={12} className="text-navy-400 shrink-0" />
                          <span>{alloc.estimated_distance_km} km · ETA {alloc.estimated_travel_min ?? '—'} min</span>
                        </div>
                      )}
                      <div className="flex items-center gap-1.5">
                        <Navigation size={12} className="text-navy-400 shrink-0" />
                        <span className="truncate">{ord.delivery_location?.address || 'Pinned address'}</span>
                      </div>
                      {alloc?.tanker_vehicle && (
                        <div className="flex items-center gap-1.5">
                          <Truck size={12} className="text-navy-400 shrink-0" />
                          <span className="truncate">{alloc.tanker_vehicle} · {(ord.volume_litres || 0).toLocaleString()} L</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {hubOrders.length === 0 && (
                <div className="text-center py-6 text-gray-500 text-xs">
                  No active orders in this hub right now.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
