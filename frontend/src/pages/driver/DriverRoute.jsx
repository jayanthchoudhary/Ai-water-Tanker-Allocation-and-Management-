import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin, Navigation as NavIcon, Truck, Clock, RefreshCw, Radio, CheckSquare
} from 'lucide-react';
import MapContainer from '../../components/common/MapContainer';
import StatusBadge from '../../components/common/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import driverApi from '../../services/driverApi';
import EmptyState from '../../components/common/EmptyState';

export default function DriverRoute() {
  const { user } = useAuth();
  const { success, error: showError } = useToast();
  const [driverData, setDriverData] = useState(null);
  const [activeDelivery, setActiveDelivery] = useState(null);
  const [routeStops, setRouteStops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [gpsSharing, setGpsSharing] = useState(false);
  const [gpsStatusMsg, setGpsStatusMsg] = useState('');
  const watchIdRef = useRef(null);

  const fetchRoute = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await driverApi.getMe();
      const d = res?.data;
      setDriverData(d || null);
      setActiveDelivery(d?.active_delivery || null);
      setRouteStops(d?.active_route_stops || (d?.active_delivery ? [d.active_delivery] : []));
    } catch (err) {
      console.warn('[DriverRoute] Failed to load route:', err);
      if (!silent) {
        setActiveDelivery(null);
        setRouteStops([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRoute(false);
    const id = setInterval(() => fetchRoute(true), 5000);
    return () => clearInterval(id);
  }, [user, fetchRoute]);

  // Clean up GPS watcher on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const pushGpsPosition = async (lat, lon, accuracy) => {
    try {
      await driverApi.updateMyLocation(lat, lon);
      setGpsStatusMsg(
        `GPS synced: ${lat.toFixed(5)}, ${lon.toFixed(5)}${accuracy ? ` (±${Math.round(accuracy)}m)` : ''} · ${new Date().toLocaleTimeString()}`
      );
      await fetchRoute();
    } catch (err) {
      setGpsStatusMsg('Failed to sync GPS coordinates to server.');
    }
  };

  const toggleLiveGps = () => {
    if (!navigator.geolocation) {
      showError('Browser geolocation is not supported on this device.');
      return;
    }

    if (gpsSharing) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setGpsSharing(false);
      setGpsStatusMsg('Live GPS sharing stopped.');
      return;
    }

    setGpsSharing(true);
    setGpsStatusMsg('Acquiring GPS signal...');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        pushGpsPosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
      },
      (geoErr) => {
        setGpsSharing(false);
        setGpsStatusMsg(`GPS unavailable: ${geoErr.message}`);
        showError(`GPS permission/signal error: ${geoErr.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  };

  const sendSingleGpsPing = () => {
    if (!navigator.geolocation) {
      showError('Browser geolocation is not supported on this device.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        pushGpsPosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
        success('Live GPS coordinates updated!');
      },
      (geoErr) => {
        showError(`GPS unavailable: ${geoErr.message}`);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const { mapMarkers, mapRoutes } = useMemo(() => {
    const markers = [];
    const routes = [];

    if (activeDelivery?.tanker_coords?.lat && activeDelivery?.tanker_coords?.lon) {
      markers.push({
        id: 'my-tanker',
        type: 'tanker',
        lat: activeDelivery.tanker_coords.lat,
        lng: activeDelivery.tanker_coords.lon,
        label: `${activeDelivery.tanker_vehicle || activeDelivery.tanker_id} (You)`,
        title: `${activeDelivery.tanker_id} · ${activeDelivery.tanker_vehicle}`,
        subtitle: driverData?.has_live_gps ? 'Live GPS Position' : 'Current Hub Position',
        active: true,
        hasLiveGps: Boolean(driverData?.has_live_gps),
      });
    }

    routeStops.forEach((stop, idx) => {
      if (stop.destination?.lat && stop.destination?.lon) {
        markers.push({
          id: `stop-${stop.id}`,
          type: 'customer',
          stopNumber: stop.route_sequence || idx + 1,
          lat: stop.destination.lat,
          lng: stop.destination.lon,
          label: `#${stop.route_sequence || idx + 1} ${stop.customer_name}`,
          title: `${stop.order_id} · ${stop.customer_name}`,
          subtitle: stop.destination.address,
          details: {
            Quantity: `${(stop.quantity || 0).toLocaleString()} L`,
            Distance: `${stop.distance} km`,
            ETA: `${stop.estimated_travel_min || 0} min`,
            Status: (stop.status || '').replace(/_/g, ' '),
          },
        });
      }
    });

    const primaryGeom = activeDelivery?.route_geometry;
    if (Array.isArray(primaryGeom) && primaryGeom.length >= 2) {
      routes.push({
        id: 'driver-route',
        coordinates: primaryGeom,
        color: '#2563eb',
        label: `${activeDelivery.tanker_vehicle || activeDelivery.tanker_id} Route`,
        distanceKm: activeDelivery.distance,
        travelMin: activeDelivery.estimated_travel_min,
        status: activeDelivery.status,
        active: true,
      });
    }

    return { mapMarkers: markers, mapRoutes: routes };
  }, [activeDelivery, routeStops, driverData]);

  if (loading && !driverData) {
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
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-gray-900">Route &amp; Map Navigation</h1>
          <button onClick={toggleLiveGps} className="btn btn-secondary btn-sm cursor-pointer">
            <Radio size={14} className={gpsSharing ? 'text-emerald-600 animate-pulse' : ''} />
            {gpsSharing ? 'Stop GPS Sharing' : 'Share Live GPS'}
          </button>
        </div>
        {gpsStatusMsg && <p className="text-xs text-navy-700 bg-navy-50 px-3 py-2 rounded-lg border border-navy-100">{gpsStatusMsg}</p>}
        <EmptyState
          title="No Active Delivery Route"
          message="You don't currently have an assigned delivery en route. Check your assignments once allocated."
          icon={NavIcon}
        />
      </div>
    );
  }

  const pickupAddress = activeDelivery.pickup?.address || 'Regional Water Depot';
  const destAddress = activeDelivery.destination?.address || 'Customer Delivery Address';

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Route &amp; Live GPS Navigation</h1>
          <p className="text-sm text-gray-500">
            {activeDelivery.id} · {activeDelivery.order_id} · {activeDelivery.distance} km · {activeDelivery.estimated_travel_min || 0} min ETA
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={activeDelivery.status} />
          <button
            type="button"
            onClick={toggleLiveGps}
            className={`btn btn-sm cursor-pointer ${gpsSharing ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'btn-secondary'}`}
          >
            <Radio size={14} className={gpsSharing ? 'animate-pulse' : ''} />
            {gpsSharing ? 'Live GPS On' : 'Share Live GPS'}
          </button>
          <button type="button" onClick={sendSingleGpsPing} className="btn btn-secondary btn-sm cursor-pointer">
            <MapPin size={14} /> Ping GPS
          </button>
          <button
            onClick={fetchRoute}
            className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-500 cursor-pointer"
            title="Refresh Route"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {gpsStatusMsg && (
        <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
          {gpsStatusMsg}
        </div>
      )}

      <MapContainer markers={mapMarkers} routes={mapRoutes} height="430px" />

      {/* Multi-stop ordered sequence */}
      {routeStops.length > 0 && (
        <div className="card p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-800">
              Assigned Delivery Sequence ({routeStops.length} stop{routeStops.length === 1 ? '' : 's'})
            </h3>
            <Link to="/driver/update-status" className="btn btn-primary btn-sm">
              <CheckSquare size={14} /> Update Dispatch Status
            </Link>
          </div>
          <div className="space-y-2">
            {routeStops.map((stop, idx) => (
              <div key={stop.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-gray-50 border border-gray-100 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-navy-800 text-white font-bold flex items-center justify-center text-[11px]">
                    #{stop.route_sequence || idx + 1}
                  </span>
                  <div>
                    <p className="font-semibold text-navy-900">
                      {stop.order_id} · {stop.customer_name} ({(stop.quantity || 0).toLocaleString()} L)
                    </p>
                    <p className="text-gray-500">{stop.destination?.address}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-gray-600 flex items-center gap-1">
                    <Clock size={12} /> {stop.distance} km · {stop.estimated_travel_min || 0} min
                  </span>
                  <StatusBadge status={stop.status} size="sm" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-2 flex items-center gap-2">
            <Truck size={15} className="text-emerald-600" /> Current Tanker / Pickup Start
          </h3>
          <p className="text-sm text-gray-700">{pickupAddress}</p>
          <p className="text-xs text-gray-400 mt-1">
            Coords: {activeDelivery.tanker_coords?.lat?.toFixed(5)}, {activeDelivery.tanker_coords?.lon?.toFixed(5)}
          </p>
        </div>
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-2 flex items-center gap-2">
            <MapPin size={15} className="text-red-500" /> Next Customer Destination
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
