import { useState, useEffect, useMemo, useCallback } from 'react';
import { MapPin, Truck, Navigation, Clock, RefreshCw, Radio, Phone, User } from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import deliveryApi from '../../services/deliveryApi';
import tankerApi from '../../services/tankerApi';
import allocationApi from '../../services/allocationApi';
import orderApi from '../../services/orderApi';
import { mapBackendOrder } from '../../utils/orderMapper';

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

export default function AdminTracking() {
  const [activeDeliveries, setActiveDeliveries] = useState([]);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [tankers, setTankers] = useState([]);
  const [activeRoutes, setActiveRoutes] = useState([]);
  const [selectedDelivery, setSelectedDelivery] = useState(null);
  const [selectedOrderPin, setSelectedOrderPin] = useState(null);
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'live_gps'
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchLiveTracking = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [delRes, ordRes, tnkRes, rtRes] = await Promise.allSettled([
        deliveryApi.getActive(),
        orderApi.getAll(),
        tankerApi.getAll(),
        allocationApi.getActiveRoutes(),
      ]);

      const deliveriesList = delRes.status === 'fulfilled' && Array.isArray(delRes.value?.data) ? delRes.value.data : [];
      const rawOrders = ordRes.status === 'fulfilled'
        ? (ordRes.value?.data?.orders || (Array.isArray(ordRes.value?.data) ? ordRes.value.data : []))
        : [];
      const mappedOrders = rawOrders
        .map(mapBackendOrder)
        .filter(o => ['pending', 'confirmed', 'allocated', 'in_transit'].includes(o.status));
      const tankersList = tnkRes.status === 'fulfilled' ? (tnkRes.value?.data?.tankers || []) : [];
      const routesList = rtRes.status === 'fulfilled' ? (rtRes.value?.data?.routes || []) : [];

      setActiveDeliveries(deliveriesList);
      setCustomerOrders(mappedOrders);
      setTankers(tankersList);
      setActiveRoutes(routesList);
      setLastUpdated(new Date());

      setSelectedDelivery(prev => {
        if (!prev) return deliveriesList[0] || null;
        return deliveriesList.find(d => d.id === prev.id) || deliveriesList[0] || null;
      });
      setSelectedOrderPin(prev => {
        if (!prev) return mappedOrders[0] || null;
        return mappedOrders.find(o => o.id === prev.id) || mappedOrders[0] || null;
      });
    } catch (err) {
      console.warn('[AdminTracking] Failed to load live tracking:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveTracking(false);
  }, [fetchLiveTracking]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const id = setInterval(() => fetchLiveTracking(true), 5000);
    return () => clearInterval(id);
  }, [autoRefresh, fetchLiveTracking]);

  const { markers, routes, liveDriverCount, liveDeliveryMap } = useMemo(() => {
    const markerList = [];
    const routeList = [];
    const placedTankerIds = new Set();
    const gpsTankerIds = new Set(tankers.filter(t => Boolean(t.has_live_gps)).map(t => t.id));
    const coveredOrderIds = new Set();
    const deliveryByOrder = new Map();

    // 1. Live Driver GPS Beacons from active deliveries first (carry driver_coords, phone, ETA, sync time)
    activeDeliveries.forEach((del) => {
      if (del.order_id) deliveryByOrder.set(del.order_id, del);
      if (del.has_live_gps) {
        const lat = del.driver_coords?.lat ?? del.tanker_coords?.lat;
        const lng = del.driver_coords?.lon ?? del.tanker_coords?.lon;
        if (lat && lng) {
          if (del.raw_tanker_id) placedTankerIds.add(del.raw_tanker_id);
          const syncAgo = formatRelativeTime(del.gps_updated_at);
          const isSelected = selectedDelivery?.id === del.id || selectedOrderPin?.id === del.order_id;
          markerList.push({
            id: `live-driver-del-${del.id}`,
            type: 'driver',
            lat,
            lng,
            label: `${del.driver_name || 'Driver'} · ${del.estimated_travel_min || '?'} min`,
            title: `${del.driver_name || 'Driver'} (${del.tanker_vehicle || del.tanker_id})`,
            subtitle: syncAgo ? `Live GPS · ${syncAgo}` : 'Live GPS Active',
            active: true,
            hasLiveGps: true,
            openPopup: isSelected,
            details: {
              Customer: del.customer_name,
              Order: del.order_id,
              Remaining: del.distance != null ? `${del.distance} km` : '—',
              ETA: del.estimated_travel_min != null ? `${del.estimated_travel_min} min` : '—',
            },
          });
        }
      }
    });

    // 2. Remaining Live GPS Tankers without an active delivery marker already placed
    tankers.forEach((t) => {
      if (!t.has_live_gps || placedTankerIds.has(t.id)) return;
      if (t.current_latitude && t.current_longitude) {
        placedTankerIds.add(t.id);
        markerList.push({
          id: `tanker-${t.id}`,
          type: 'driver',
          lat: t.current_latitude,
          lng: t.current_longitude,
          label: `${t.driver_name || t.vehicle_number} · GPS`,
          title: `TK-${String(t.id).padStart(3, '0')} (${t.vehicle_number})`,
          subtitle: t.driver_name ? `Driver: ${t.driver_name}` : 'Live GPS Active',
          active: true,
          hasLiveGps: true,
          details: {
            Status: (t.status || '').replace(/_/g, ' '),
            Capacity: `${(t.capacity_litres || 0).toLocaleString()} L`,
            GPS: 'Live GPS Active',
          },
        });
      }
    });

    // 3. Customer Destination Pins from Active Deliveries
    activeDeliveries.forEach((del) => {
      coveredOrderIds.add(del.order_id);
      if (filterMode === 'live_gps' && !del.has_live_gps) return;
      const dest = del.destination || {};
      if (dest.lat && dest.lon) {
        markerList.push({
          id: `dest-${del.id}`,
          type: 'customer',
          lat: dest.lat,
          lng: dest.lon,
          label: `${del.order_id} · ${del.customer_name}`,
          title: `${del.id} (${del.order_id})`,
          subtitle: dest.address,
          openPopup: !selectedOrderPin && selectedDelivery?.id === del.id,
          details: {
            Customer: del.customer_name,
            Quantity: `${(del.quantity || 0).toLocaleString()} L`,
            Driver: del.driver_name || 'Assigned',
            Status: del.status.replace(/_/g, ' '),
          },
        });
      }
    });

    // 4. Remaining Pending / Confirmed Customer Order Pins
    customerOrders.forEach((ord) => {
      if (coveredOrderIds.has(ord.id)) return;
      if (filterMode === 'live_gps' && !ord.hasLiveGps) return;
      if (ord.location?.lat && ord.location?.lng) {
        markerList.push({
          id: `order-pin-${ord.id}`,
          type: ord.isEmergency ? 'emergency' : 'customer',
          lat: ord.location.lat,
          lng: ord.location.lng,
          label: `${ord.id} · ${ord.location.area || ord.customerName}`,
          title: `${ord.id} · ${ord.customerName}`,
          subtitle: ord.location.address,
          openPopup: selectedOrderPin?.id === ord.id,
          details: {
            Quantity: `${(ord.quantity || 0).toLocaleString()} L`,
            Priority: ord.priority,
            Status: ord.status.replace(/_/g, ' '),
            Coordinates: `${Number(ord.location.lat).toFixed(5)}, ${Number(ord.location.lng).toFixed(5)}`,
          },
        });
      }
    });

    // 5. Live OSRM Road Routes (prefer dynamically recalculated activeDeliveries geometry, fall back to activeRoutes)
    const routedTankerIds = new Set();
    activeDeliveries.forEach((del, idx) => {
      if (del.has_live_gps && Array.isArray(del.route_geometry) && del.route_geometry.length >= 2) {
        if (del.raw_tanker_id) routedTankerIds.add(del.raw_tanker_id);
        routeList.push({
          id: `del-rt-${del.id}`,
          coordinates: del.route_geometry,
          color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
          label: `${del.driver_name || del.tanker_vehicle} → ${del.customer_name}`,
          distanceKm: del.distance,
          travelMin: del.estimated_travel_min,
          status: del.status,
          active: selectedDelivery?.id === del.id || selectedOrderPin?.id === del.order_id,
        });
      }
    });

    activeRoutes.forEach((rt, idx) => {
      if (routedTankerIds.has(rt.tanker_id)) return;
      const isLive = Boolean(rt.has_live_gps) || gpsTankerIds.has(rt.tanker_id);
      if (isLive && Array.isArray(rt.geometry) && rt.geometry.length >= 2) {
        const isSelected = selectedDelivery && selectedDelivery.raw_tanker_id === rt.tanker_id;
        routeList.push({
          id: `rt-${rt.tanker_id}`,
          coordinates: rt.geometry,
          color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
          label: `${rt.tanker_vehicle} · ${rt.driver_name}`,
          distanceKm: rt.total_distance_km,
          travelMin: rt.total_travel_min,
          status: rt.tanker_status,
          active: isSelected || activeRoutes.length === 1,
        });
      }
    });

    return {
      markers: markerList,
      routes: routeList,
      liveDriverCount: placedTankerIds.size,
      liveDeliveryMap: deliveryByOrder,
    };
  }, [tankers, activeDeliveries, customerOrders, activeRoutes, selectedDelivery, selectedOrderPin, filterMode]);

  const filteredOrders = useMemo(() => {
    if (filterMode === 'live_gps') {
      return customerOrders.filter(o => o.hasLiveGps || liveDeliveryMap.get(o.id)?.has_live_gps);
    }
    return customerOrders;
  }, [customerOrders, filterMode, liveDeliveryMap]);

  const focusedOrder = selectedOrderPin;
  const focusedDelivery = (focusedOrder && liveDeliveryMap.get(focusedOrder.id)) || selectedDelivery;

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] p-5 text-white shadow-md shadow-slate-900/10 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-white">Live Fleet &amp; Driver GPS Tracking</h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
            {customerOrders.length} active customer pin(s) ·{' '}
            {liveDriverCount > 0
              ? `${liveDriverCount} driver(s) sharing live GPS`
              : 'Waiting for drivers to start live GPS sharing'}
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
          <button onClick={() => fetchLiveTracking(false)} disabled={loading} className="btn btn-sm btn-primary border-0 cursor-pointer">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* OpenStreetMap + Leaflet + OSRM Map */}
        <div className="lg:col-span-3">
          <MapContainer markers={markers} routes={routes} zoom={14} height="550px">
            {(focusedOrder || focusedDelivery) && (
              <div className="m-3 p-4 bg-white/95 backdrop-blur rounded-xl shadow-lg border border-gray-200">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-navy-800">
                      {focusedOrder ? `${focusedOrder.id} · ${focusedOrder.customerName}` : `${focusedDelivery.id} (${focusedDelivery.order_id})`}
                    </span>
                    {(focusedDelivery?.has_live_gps || focusedOrder?.hasLiveGps) ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                        <Radio size={10} className="animate-pulse" />
                        Live GPS {formatRelativeTime(focusedDelivery?.gps_updated_at || focusedOrder?.lastGpsUpdate) || 'Active'}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                        Awaiting Driver GPS
                      </span>
                    )}
                  </div>
                  <StatusBadge status={focusedOrder ? (focusedOrder.deliveryStatus || focusedOrder.status) : focusedDelivery.status} size="sm" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-gray-500">Driver:</span>{' '}
                    <span className="font-semibold text-gray-900">
                      {focusedDelivery?.driver_name || focusedOrder?.driverName || 'Unassigned'}
                    </span>
                    {(focusedDelivery?.driver_phone || focusedOrder?.driverPhone) && (
                      <a
                        href={`tel:${focusedDelivery?.driver_phone || focusedOrder?.driverPhone}`}
                        className="ml-2 inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                      >
                        <Phone size={11} /> Call
                      </a>
                    )}
                  </div>
                  <div>
                    <span className="text-gray-500">Tanker:</span>{' '}
                    <span className="font-semibold text-gray-900">
                      {focusedDelivery?.tanker_vehicle || focusedOrder?.tankerVehicle || focusedOrder?.tankerId || 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500">Remaining / ETA:</span>{' '}
                    <span className="font-semibold text-gray-900">
                      {focusedDelivery?.distance != null
                        ? `${focusedDelivery.distance} km · ${focusedDelivery.estimated_travel_min || 0} min`
                        : (focusedOrder?.estimatedETA || '—')}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-gray-500">Address:</span>{' '}
                    <span className="font-medium text-gray-800">{focusedOrder?.location?.address || focusedDelivery?.destination?.address}</span>
                  </div>
                </div>
              </div>
            )}
          </MapContainer>
        </div>

        {/* Sidebar */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-800">
              Active Pins ({filteredOrders.length})
            </h3>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-2 py-1 rounded-md cursor-pointer ${filterMode === 'all' ? 'bg-white text-navy-800 shadow-xs' : 'text-slate-600'}`}
              >
                All ({customerOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('live_gps')}
                className={`px-2 py-1 rounded-md cursor-pointer ${filterMode === 'live_gps' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600'}`}
              >
                Live GPS ({liveDriverCount})
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-[500px] overflow-y-auto">
            {filteredOrders.map(ord => {
              const linkedDelivery = liveDeliveryMap.get(ord.id);
              const hasLive = Boolean(linkedDelivery?.has_live_gps || ord.hasLiveGps);
              const syncAgo = formatRelativeTime(linkedDelivery?.gps_updated_at || ord.lastGpsUpdate);
              const isSelected = selectedOrderPin?.id === ord.id;
              return (
                <div
                  key={ord.id}
                  onClick={() => {
                    setSelectedOrderPin(ord);
                    setSelectedDelivery(linkedDelivery || null);
                  }}
                  className={`card p-3 cursor-pointer transition-all hover:shadow-md ${isSelected ? 'ring-2 ring-navy-500 bg-navy-50/70' : ''}`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-navy-700">{ord.id}</span>
                      {hasLive && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-bold">
                          ● LIVE
                        </span>
                      )}
                    </div>
                    <StatusBadge status={ord.deliveryStatus || ord.status} size="sm" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs text-gray-800 font-medium">
                      <MapPin size={12} className="text-emerald-600 shrink-0" />
                      <span className="truncate">{ord.location?.area || ord.customerName}</span>
                    </div>
                    {(linkedDelivery?.driver_name || ord.driverName) && (
                      <div className="flex items-center gap-1.5 text-xs text-gray-600">
                        <User size={12} className="text-blue-600 shrink-0" />
                        <span className="truncate">
                          {linkedDelivery?.driver_name || ord.driverName}
                          {syncAgo ? ` · ${syncAgo}` : ''}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5 text-xs text-gray-600">
                      <Navigation size={12} className="text-navy-400 shrink-0" />
                      <span className="truncate">{ord.location?.address}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-gray-500">
                      <Clock size={12} className="text-navy-400 shrink-0" />
                      <span>
                        {linkedDelivery?.estimated_travel_min != null
                          ? `ETA ${linkedDelivery.estimated_travel_min} min (${linkedDelivery.distance} km)`
                          : (ord.estimatedETA || 'Pending dispatch')}
                      </span>
                    </div>
                    {(linkedDelivery?.tanker_vehicle || ord.tankerVehicle) && (
                      <div className="flex items-center gap-1.5 text-xs text-gray-600">
                        <Truck size={12} className="text-navy-400 shrink-0" />
                        <span className="truncate">
                          {linkedDelivery?.tanker_vehicle || ord.tankerVehicle} · {(ord.quantity || 0).toLocaleString()} L
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredOrders.length === 0 && (
              <div className="text-center py-8 text-gray-500 text-sm">
                {filterMode === 'live_gps'
                  ? 'No drivers currently broadcasting live GPS.'
                  : 'No active or pending customer delivery pins right now.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
