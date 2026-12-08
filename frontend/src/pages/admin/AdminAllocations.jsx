import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Zap, CheckCircle, AlertCircle, Loader2, RefreshCw, AlertTriangle,
  Truck, User, Route, MapPin, Clock, Navigation, Eye
} from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import MapContainer from '../../components/common/MapContainer';
import { useToast } from '../../context/ToastContext';
import allocationApi from '../../services/allocationApi';
import orderApi from '../../services/orderApi';
import tankerApi from '../../services/tankerApi';
import driverApi from '../../services/driverApi';
import { mapBackendOrder } from '../../utils/orderMapper';

const ROUTE_COLORS = ['#2563eb', '#059669', '#7c3aed', '#d97706', '#0891b2', '#db2777'];

export default function AdminAllocations() {
  const [pendingOrders, setPendingOrders] = useState([]);
  const [allTankers, setAllTankers] = useState([]);
  const [availableDrivers, setAvailableDrivers] = useState([]);
  const [results, setResults] = useState(null);
  const [activeRoutes, setActiveRoutes] = useState([]);
  const [previewRoutes, setPreviewRoutes] = useState(null);
  const [unservedRequests, setUnservedRequests] = useState([]);
  const [optSummary, setOptSummary] = useState(null);
  const [routingSource, setRoutingSource] = useState(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const { success, error: showError, info } = useToast();

  const availableTankers = useMemo(
    () => allTankers.filter(t => t.status === 'available'),
    [allTankers]
  );
  const inTransitTankers = useMemo(
    () => allTankers.filter(t => t.status === 'in_transit'),
    [allTankers]
  );
  const displayedRoutes = previewRoutes && previewRoutes.length > 0 ? previewRoutes : activeRoutes;

  const fetchResources = useCallback(async ({ clearPreview = false } = {}) => {
    setLoading(true);
    try {
      const [ordersRes, tankersRes, driversRes, routesRes] = await Promise.allSettled([
        orderApi.getAll({ status: 'pending' }),
        tankerApi.getAll(),
        driverApi.getAll({ status: 'available' }),
        allocationApi.getActiveRoutes(),
      ]);

      if (ordersRes.status === 'fulfilled' && ordersRes.value?.data) {
        const raw = ordersRes.value.data.orders || (Array.isArray(ordersRes.value.data) ? ordersRes.value.data : []);
        setPendingOrders(raw.filter(o => o.status === 'pending' || o.status === 'confirmed').map(mapBackendOrder));
      } else {
        setPendingOrders([]);
      }

      if (tankersRes.status === 'fulfilled' && tankersRes.value?.data) {
        const rawT = tankersRes.value.data.tankers || (Array.isArray(tankersRes.value.data) ? tankersRes.value.data : []);
        setAllTankers(
          rawT.map(t => ({
            id: `TK-${String(t.id).padStart(3, '0')}`,
            rawId: t.id,
            vehicleNumber: t.vehicle_number || t.vehicleNumber,
            capacity: t.capacity_litres || t.capacity || 10000,
            status: t.status,
            driverName: t.driver_name || null,
            lat: t.current_latitude,
            lng: t.current_longitude,
            hasLiveGps: Boolean(t.has_live_gps),
            zone: t.zone,
          }))
        );
      } else {
        setAllTankers([]);
      }

      if (driversRes.status === 'fulfilled' && driversRes.value?.data) {
        const rawD = driversRes.value.data.drivers || (Array.isArray(driversRes.value.data) ? driversRes.value.data : []);
        setAvailableDrivers(
          rawD.filter(d => (d.availability_status || d.status) === 'available').map(d => ({
            id: `DRV-${String(d.id).padStart(3, '0')}`,
            rawId: d.id,
            name: d.name || `Driver #${d.id}`,
            license: d.license_number || d.license,
            status: d.availability_status || d.status || 'available',
            zone: d.zone,
          }))
        );
      } else {
        setAvailableDrivers([]);
      }

      if (routesRes.status === 'fulfilled' && Array.isArray(routesRes.value?.data?.routes)) {
        const fetchedRoutes = routesRes.value.data.routes;
        setActiveRoutes(fetchedRoutes);
        if (clearPreview) {
          setPreviewRoutes(null);
        }
        // Populate active allocations table from committed DB routes if no run/preview results exist
        setResults((prev) => {
          if (!clearPreview && prev !== null) return prev;
          const activeRows = [];
          fetchedRoutes.forEach((rt) => {
            (rt.stops || []).forEach((st) => {
              activeRows.push({
                allocationId: st.allocation_id,
                orderId: st.order_code,
                orderPriority: st.priority || 'normal',
                orderQuantity: st.quantity_litres || 0,
                customerName: st.customer_name || 'Customer',
                tankerId: rt.tanker_code,
                tankerVehicle: rt.tanker_vehicle,
                tankerCapacity: rt.tanker_capacity_litres || 0,
                driverName: rt.driver_name || 'Assigned Driver',
                stopSequence: st.stop_sequence,
                totalStopsOnRoute: rt.stops?.length || 1,
                distance: st.cumulative_distance_km || 0,
                estimatedTime: st.cumulative_travel_min || 0,
                status: 'active',
                reason: null,
                factors: null,
              });
            });
          });
          return activeRows.length > 0 ? activeRows : null;
        });
      } else {
        setActiveRoutes([]);
      }
    } catch (err) {
      console.error('[AdminAllocations] Failed to load resources:', err);
      showError('Failed to load fleet resources from database');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  const executeOptimization = async (commitChanges) => {
    if (pendingOrders.length === 0) {
      info('No pending orders to optimize.');
      return;
    }

    setRunning(true);
    try {
      const res = commitChanges
        ? await allocationApi.runAllocation()
        : await allocationApi.optimizeRoutes(false);

      const data = res?.data;
      if (data) {
        const rawAlloc = data.allocations || [];
        const mapped = rawAlloc.map(a => {
          const isAllocated = a.status === 'allocated';
          return {
            allocationId: a.allocation_id,
            orderId: a.order_code || `ORD-2026-${String(a.order_id).padStart(3, '0')}`,
            orderPriority: a.order_priority || 'normal',
            orderQuantity: a.order_quantity || 10000,
            customerName: a.customer_name || 'Customer',
            tankerId: a.tanker_code || (a.tanker_id ? `TK-${String(a.tanker_id).padStart(3, '0')}` : 'N/A'),
            tankerVehicle: a.tanker_vehicle || '',
            tankerCapacity: a.tanker_capacity || 0,
            driverName: a.driver_name || 'Unassigned',
            stopSequence: a.stop_sequence || null,
            totalStopsOnRoute: a.total_stops_on_route || null,
            predictedDemandL: a.predicted_demand_L || 0,
            distance: a.distance_km || 0,
            estimatedTime: a.estimated_travel_min || 0,
            status: isAllocated ? (commitChanges ? 'allocated' : 'recommended') : a.status,
            reason: a.reason || null,
            factors: a.factors || null,
          };
        });

        setResults(mapped);
        setUnservedRequests(data.unserved_requests || []);
        setOptSummary(data.summary || null);
        setRoutingSource(data.routing_source || null);
        setIsPreviewMode(!commitChanges);
        if (!commitChanges) {
          setPreviewRoutes(data.routes && data.routes.length > 0 ? data.routes : null);
        }

        const allocatedCount = data.summary?.allocated || 0;
        const unallocatedCount = data.summary?.unallocated || 0;
        if (allocatedCount > 0) {
          success(
            commitChanges
              ? `OR-Tools Optimization Committed! ${allocatedCount} order(s) assigned across ${data.routes?.length || 0} tanker route(s).`
              : `OR-Tools Preview Ready: ${allocatedCount} order(s) matched across ${data.routes?.length || 0} route(s), ${unallocatedCount} unserved.`
          );
        } else {
          showError(data.unserved_requests?.[0]?.reason || 'No orders could be allocated due to fleet/capacity constraints.');
        }

        if (commitChanges) {
          await fetchResources({ clearPreview: true });
        }
      }
    } catch (err) {
      console.error('[AdminAllocations] OR-Tools optimization error:', err);
      showError(err.response?.data?.detail || err.message || 'OR-Tools optimization failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleApprove = async (r) => {
    try {
      if (r.allocationId) {
        await allocationApi.approve(r.allocationId);
      }
      success(`Allocation for ${r.orderId} approved and scheduled for dispatch!`);
      setResults(prev => prev.map(item => item.orderId === r.orderId ? { ...item, status: 'active' } : item));
    } catch {
      showError('Failed to approve allocation');
    }
  };

  // Build Leaflet markers & OSRM route polylines from routes + any remaining pending order pins
  const { mapMarkers, mapRoutes } = useMemo(() => {
    const markers = [];
    const routes = [];
    const coveredOrderIds = new Set();

    displayedRoutes.forEach((rt, idx) => {
      const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
      // Only show tanker GPS marker when real live GPS hardware is active
      if (rt.has_live_gps && rt.start_coords?.lat && rt.start_coords?.lon) {
        markers.push({
          id: `tanker-${rt.tanker_id}`,
          type: 'tanker',
          lat: rt.start_coords.lat,
          lng: rt.start_coords.lon,
          label: `${rt.tanker_vehicle || rt.tanker_code} (${rt.driver_name})`,
          title: `${rt.tanker_code} · ${rt.tanker_vehicle}`,
          subtitle: `Driver: ${rt.driver_name}`,
          active: true,
          hasLiveGps: true,
          details: {
            Capacity: `${(rt.tanker_capacity_litres || 0).toLocaleString()} L`,
            Load: `${(rt.total_load_litres || 0).toLocaleString()} L (${rt.capacity_utilization_pct}%)`,
            Stops: rt.stops?.length || 0,
            Distance: `${rt.total_distance_km} km`,
            ETA: `${rt.total_travel_min} min`,
          },
        });
      }

      if (Array.isArray(rt.geometry) && rt.geometry.length >= 2) {
        routes.push({
          id: `route-${rt.tanker_id}`,
          coordinates: rt.geometry,
          color,
          label: `${rt.tanker_code} (${rt.stops?.length || 0} stops)`,
          distanceKm: rt.total_distance_km,
          travelMin: rt.total_travel_min,
          status: rt.tanker_status || 'optimized',
          active: true,
        });
      }

      (rt.stops || []).forEach((st) => {
        coveredOrderIds.add(st.order_id);
        if (st.lat && st.lon) {
          markers.push({
            id: `stop-${st.order_id}`,
            type: st.is_emergency ? 'emergency' : 'customer',
            stopNumber: st.stop_sequence,
            lat: st.lat,
            lng: st.lon,
            label: `#${st.stop_sequence} ${st.order_code} (${(st.quantity_litres / 1000).toFixed(1)}K L)`,
            title: `${st.order_code} · ${st.customer_name}`,
            subtitle: st.address,
            details: {
              Sequence: `Stop #${st.stop_sequence}`,
              Quantity: `${(st.quantity_litres || 0).toLocaleString()} L`,
              Priority: st.priority,
              Distance: `${st.cumulative_distance_km} km`,
              ETA: `${st.cumulative_travel_min} min`,
              Status: st.delivery_status || 'allocated',
            },
          });
        }
      });
    });

    // Always display remaining pending customer order pins on the map too
    pendingOrders.forEach((o) => {
      if (coveredOrderIds.has(o.rawId)) return;
      if (o.location?.lat && o.location?.lng) {
        markers.push({
          id: `pending-ord-${o.rawId}`,
          type: o.isEmergency ? 'emergency' : 'customer',
          lat: o.location.lat,
          lng: o.location.lng,
          label: `${o.id} (Pending · ${(o.quantity / 1000).toFixed(1)}K L)`,
          title: `${o.id} · ${o.customerName} (Awaiting Allocation)`,
          subtitle: o.location.address,
          details: { Quantity: `${o.quantity.toLocaleString()} L`, Priority: o.priority, Status: 'pending' },
        });
      }
    });

    return { mapMarkers: markers, mapRoutes: routes };
  }, [displayedRoutes, pendingOrders]);

  const canOptimize = pendingOrders.length > 0 && availableTankers.length > 0 && availableDrivers.length > 0;

  return (
    <div className="space-y-6">
      {/* Executive Command Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] p-6 text-white shadow-lg shadow-slate-900/10 border border-slate-800/80">
        <div className="pointer-events-none absolute -right-12 -top-12 w-56 h-56 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-[11px] font-semibold text-blue-200 mb-1.5">
              Google OR-Tools CVRP + OSRM
            </span>
            <h1 className="text-2xl font-extrabold text-white">Intelligent Route Optimization</h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              Balances tanker capacity, driver availability, road travel time, emergency priority &amp; ML predicted demand
            </p>
          </div>
          <button
            onClick={() => fetchResources({ clearPreview: true })}
            disabled={loading}
            className="btn btn-sm bg-white/10 hover:bg-white/15 text-white border border-white/15 self-start sm:self-auto cursor-pointer shrink-0"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh Data
          </button>
        </div>
      </div>

      {/* Resource Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Pending Orders</h3>
            <span className={`text-lg font-bold ${pendingOrders.length > 0 ? 'text-amber-600' : 'text-gray-400'}`}>
              {pendingOrders.length}
            </span>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {pendingOrders.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">No pending orders awaiting allocation</p>
            ) : (
              pendingOrders.map(o => (
                <div key={o.id} className="flex items-center justify-between text-xs p-2.5 bg-gray-50 rounded-lg border border-gray-100">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-navy-800">{o.id}</span>
                      {o.isEmergency && (
                        <span className="bg-red-100 text-red-700 text-[10px] font-bold px-1.5 py-0.2 rounded">
                          EMERGENCY
                        </span>
                      )}
                    </div>
                    <p className="text-gray-500 text-[11px] mt-0.5">{o.customerName} · {o.quantity.toLocaleString()} L</p>
                  </div>
                  <PriorityBadge priority={o.priority} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Fleet Tankers</h3>
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${availableTankers.length > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
              {availableTankers.length} ready · {inTransitTankers.length} in transit
            </span>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {allTankers.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">No tankers registered in fleet</p>
            ) : (
              allTankers.map(t => (
                <div key={t.id} className="flex items-center justify-between text-xs p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="flex items-center gap-2">
                    <Truck size={14} className="text-slate-700" />
                    <div>
                      <span className="font-semibold text-slate-900">{t.id}</span>
                      <span className="text-slate-400 font-mono ml-2">({t.vehicleNumber})</span>
                      <p className="text-slate-500 text-[11px]">{(t.capacity / 1000).toFixed(0)}K Litres capacity</p>
                    </div>
                  </div>
                  <StatusBadge status={t.status} size="sm" />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Available Drivers</h3>
            <span className={`text-lg font-bold ${availableDrivers.length > 0 ? 'text-blue-600' : 'text-gray-400'}`}>
              {availableDrivers.length}
            </span>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {availableDrivers.length === 0 ? (
              <div className="text-center py-4">
                <p className="text-xs text-gray-400">No active drivers in fleet</p>
                <p className="text-[10px] text-navy-500 mt-1">Drivers registering via Create Account will appear here</p>
              </div>
            ) : (
              availableDrivers.map(d => (
                <div key={d.id} className="flex items-center justify-between text-xs p-2.5 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="flex items-center gap-2">
                    <User size={14} className="text-emerald-600" />
                    <div>
                      <span className="font-semibold text-gray-800">{d.name}</span>
                      <p className="text-gray-400 font-mono text-[10px]">{d.license}</p>
                    </div>
                  </div>
                  <StatusBadge status={d.status} size="sm" />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Actionable Fleet Shortage Notice when pending orders exist but 0 tankers/drivers are free */}
      {pendingOrders.length > 0 && (availableTankers.length === 0 || availableDrivers.length === 0) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <p className="font-bold">
                {pendingOrders.length} pending order(s) waiting, but {availableTankers.length} available tanker(s) &amp; {availableDrivers.length} available driver(s) right now.
              </p>
              <p className="text-amber-800 mt-0.5">
                {inTransitTankers.length > 0
                  ? `${inTransitTankers.length} tanker(s) are currently in transit on active deliveries. Complete an active delivery or add a tanker to assign remaining pending orders.`
                  : 'Add an available tanker and driver to allocate these pending orders.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link to="/admin/deliveries" className="btn btn-secondary btn-sm">View Deliveries</Link>
            <Link to="/admin/tankers" className="btn btn-secondary btn-sm">Manage Tankers</Link>
          </div>
        </div>
      )}

      {/* OR-Tools Execution Bar */}
      <div className="card p-5 flex flex-col items-center justify-center bg-gradient-to-r from-slate-50 via-blue-50/40 to-slate-50 gap-3">
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => executeOptimization(false)}
            disabled={running || !canOptimize}
            className="btn btn-secondary px-5 py-2.5 flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {running ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}
            Preview OR-Tools Routes
          </button>

          <button
            onClick={() => executeOptimization(true)}
            disabled={running || !canOptimize}
            className="btn btn-primary btn-lg px-8 shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {running ? (
              <><Loader2 size={18} className="animate-spin" /> Optimizing Routes with OR-Tools...</>
            ) : (
              <><Zap size={18} /> Run Intelligent Allocation</>
            )}
          </button>
        </div>
        <p className="text-xs text-slate-500 text-center">
          {pendingOrders.length === 0
            ? 'All pending orders are currently allocated. Active routes are shown on the map below.'
            : !canOptimize
              ? `Waiting for at least 1 available tanker & driver to optimize ${pendingOrders.length} pending order(s).`
              : `Ready to optimize ${pendingOrders.length} pending order(s) across ${availableTankers.length} tanker(s) and ${availableDrivers.length} driver(s).`}
        </p>
      </div>

      {/* OR-Tools Optimization Summary Banner */}
      {optSummary && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <MetricBox label="Engine Mode" value={isPreviewMode ? 'Dry-Run Preview' : 'Committed to DB'} sub={`Matrix: ${routingSource || 'osrm'}`} />
          <MetricBox label="Orders Served" value={`${optSummary.allocated} / ${optSummary.total}`} sub={`${optSummary.unallocated} unserved`} />
          <MetricBox label="Tankers Dispatched" value={optSummary.active_tankers_used ?? 0} sub={`${(optSummary.total_litres_allocated || 0).toLocaleString()} L total`} />
          <MetricBox label="Total Route Distance" value={`${optSummary.total_distance_km || 0} km`} sub={`Est. ${optSummary.total_travel_min || 0} min travel`} />
          <MetricBox label="ML Network Demand" value={`${((optSummary.network_predicted_demand_L || 0) / 1000).toFixed(0)}K L`} sub="Used in priority scoring" />
        </div>
      )}

      {/* Interactive OpenStreetMap + Leaflet + OSRM Route Map */}
      {(mapMarkers.length > 0 || mapRoutes.length > 0) && (
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                <Navigation size={16} className="text-navy-700" />
                {isPreviewMode ? 'OR-Tools Preview Route Map' : 'Optimized Tanker Routes (OpenStreetMap + OSRM)'}
              </h3>
              <p className="text-xs text-gray-500">
                Displays tanker positions, numbered delivery stop sequences, emergencies (red), and road-network polylines
              </p>
            </div>
            <span className="text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md border border-slate-200">
              {displayedRoutes.length} Route(s)
            </span>
          </div>
          <div className="card-body p-3">
            <MapContainer markers={mapMarkers} routes={mapRoutes} height="430px" />
          </div>
        </div>
      )}

      {/* Multi-Stop Tanker Route Sequences */}
      {displayedRoutes.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-gray-800 flex items-center gap-2">
            <Route size={18} className="text-blue-600" />
            Optimal Tanker Assignments &amp; Delivery Sequences
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {displayedRoutes.map((rt, idx) => (
              <div key={rt.tanker_id || idx} className="card p-4 space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-gray-100 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full inline-block"
                        style={{ backgroundColor: ROUTE_COLORS[idx % ROUTE_COLORS.length] }}
                      />
                      <span className="font-bold text-navy-900 text-sm">
                        {rt.tanker_code} ({rt.tanker_vehicle})
                      </span>
                      <span className="text-xs px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full font-semibold">
                        {rt.stops?.length || 0} Stop(s)
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      Driver: <strong className="text-gray-700">{rt.driver_name}</strong> · Source: {rt.geometry_source || 'osrm'}
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="font-bold text-navy-800">{rt.total_distance_km} km · {rt.total_travel_min} min</p>
                    <p className="text-gray-500">
                      Load {(rt.total_load_litres || 0).toLocaleString()} / {(rt.tanker_capacity_litres || 0).toLocaleString()} L ({rt.capacity_utilization_pct}%)
                    </p>
                  </div>
                </div>

                {/* Capacity Utilization Bar */}
                <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-navy-700 rounded-full"
                    style={{ width: `${Math.min(100, rt.capacity_utilization_pct || 0)}%` }}
                  />
                </div>

                {/* Ordered Stop Sequence */}
                <div className="space-y-2">
                  {(rt.stops || []).map((st) => (
                    <div key={st.order_id} className="flex items-start justify-between gap-2 p-2.5 bg-gray-50 rounded-lg border border-gray-100 text-xs">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className={`w-6 h-6 rounded-full text-white font-bold flex items-center justify-center shrink-0 text-[11px] ${st.is_emergency ? 'bg-red-600' : 'bg-navy-700'}`}>
                          #{st.stop_sequence}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-navy-900">{st.order_code}</span>
                            <span className="text-gray-600">· {st.customer_name}</span>
                            <PriorityBadge priority={st.priority} />
                          </div>
                          <p className="text-[11px] text-gray-500 truncate mt-0.5">
                            <MapPin size={11} className="inline mr-1 text-gray-400" />
                            {st.address}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-bold text-blue-700">{(st.quantity_litres || 0).toLocaleString()} L</p>
                        <p className="text-[11px] text-gray-500 flex items-center justify-end gap-1">
                          <Clock size={10} /> {st.cumulative_distance_km} km · {st.cumulative_travel_min} min
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Unserved Requests Alert Table */}
      {unservedRequests.length > 0 && (
        <div className="card border-red-200">
          <div className="card-header bg-red-50/70 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-red-600" />
              <h3 className="text-sm font-semibold text-red-900">
                Unserved Requests ({unservedRequests.length}) — Capacity / Fleet Constraints
              </h3>
            </div>
          </div>
          <div className="divide-y divide-red-100">
            {unservedRequests.map((u) => (
              <div key={u.order_id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-navy-900">{u.order_code}</span> · {u.customer_name} ·{' '}
                  <strong>{(u.order_quantity || 0).toLocaleString()} L</strong> · <PriorityBadge priority={u.order_priority} />
                </div>
                <span className="text-red-700 font-medium">{u.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Allocation Results Table */}
      {results && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-800">Detailed Order Allocation Results</h2>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1 text-green-600 font-semibold">
                <CheckCircle size={14} /> {results.filter(r => ['recommended', 'allocated', 'active'].includes(r.status)).length} Allocated
              </span>
              <span className="flex items-center gap-1 text-red-600 font-semibold">
                <AlertCircle size={14} /> {results.filter(r => !['recommended', 'allocated', 'active'].includes(r.status)).length} Unserved
              </span>
            </div>
          </div>

          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Priority</th>
                  <th>Quantity</th>
                  <th>Assigned Tanker</th>
                  <th>Stop #</th>
                  <th>Driver</th>
                  <th>Cumul. Dist</th>
                  <th>ETA</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, idx) => {
                  const isSuccess = ['recommended', 'allocated', 'active'].includes(r.status);
                  return (
                    <tr key={idx}>
                      <td className="font-semibold text-navy-800">{r.orderId}</td>
                      <td className="text-gray-700">{r.customerName}</td>
                      <td><PriorityBadge priority={r.orderPriority} /></td>
                      <td className="text-gray-700 font-medium">{r.orderQuantity.toLocaleString()} L</td>
                      <td className="font-mono">{r.tankerId}</td>
                      <td className="font-semibold text-navy-700">{r.stopSequence ? `#${r.stopSequence}/${r.totalStopsOnRoute}` : '—'}</td>
                      <td>{r.driverName}</td>
                      <td>{isSuccess ? `${r.distance} km` : '—'}</td>
                      <td>{isSuccess ? `${r.estimatedTime} min` : '—'}</td>
                      <td>
                        {isSuccess ? (
                          <StatusBadge status={r.status} />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 text-xs font-semibold bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                            <AlertTriangle size={12} /> {r.reason || 'Unserved'}
                          </span>
                        )}
                      </td>
                      <td>
                        {isSuccess && !isPreviewMode && r.allocationId && r.status !== 'active' ? (
                          <button
                            onClick={() => handleApprove(r)}
                            className="btn btn-primary btn-sm cursor-pointer"
                          >
                            Approve
                          </button>
                        ) : r.status === 'active' ? (
                          <span className="text-xs font-semibold text-emerald-700">Confirmed</span>
                        ) : isSuccess && isPreviewMode ? (
                          <span className="text-xs text-slate-400">Preview</span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Multi-Factor AI Breakdown */}
          {results.some(r => r.factors) && (
            <div className="card">
              <div className="card-header">
                <h3 className="text-sm font-semibold text-gray-800">Multi-Factor Allocation Scores</h3>
              </div>
              <div className="card-body">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                  {results.filter(r => r.factors).slice(0, 3).map((r, idx) => (
                    <div key={idx} className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                      <p className="text-xs font-bold text-navy-800 mb-2">{r.orderId} · {r.customerName}</p>
                      <Factor label="Priority & Demand" value={r.factors.priorityScore} />
                      <Factor label="Distance Match" value={r.factors.distanceScore} />
                      <Factor label="Route Cap. Util" value={r.factors.capacityMatch} />
                      <Factor label="Availability" value={r.factors.availability} />
                    </div>
                  ))}
                  <div className="p-3 bg-navy-50/70 rounded-xl border border-navy-100 flex flex-col items-center justify-center text-center">
                    <Zap size={22} className="text-navy-600 mb-2" />
                    <p className="text-xs font-semibold text-navy-900">Google OR-Tools CVRP</p>
                    <p className="text-[11px] text-navy-600 mt-1">OSRM Road Matrix + Capacity + Priorities + ML Demand</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MetricBox({ label, value, sub }) {
  return (
    <div className="card p-3.5">
      <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">{label}</p>
      <p className="text-base font-bold text-gray-900 mt-0.5">{value}</p>
      {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function Factor({ label, value }) {
  return (
    <div className="flex items-center justify-between text-xs mb-1.5">
      <span className="text-gray-500">{label}</span>
      <div className="flex items-center gap-1.5">
        <div className="w-12 h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full ${value >= 80 ? 'bg-green-500' : value >= 60 ? 'bg-amber-500' : 'bg-red-400'}`}
            style={{ width: `${value}%` }}
          />
        </div>
        <span className="font-semibold text-gray-700 w-6 text-right">{value}</span>
      </div>
    </div>
  );
}
