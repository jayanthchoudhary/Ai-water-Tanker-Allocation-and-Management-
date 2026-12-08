import { useState, useEffect, useRef, useCallback } from 'react';
import { Radio, MapPin, Navigation } from 'lucide-react';
import driverApi from '../../services/driverApi';
import { useToast } from '../../context/ToastContext';

/**
 * Persistent live GPS broadcaster rendered for logged-in drivers across all driver tabs.
 * Shares real browser geolocation coordinates with Customers, Operators, and Admins.
 */
export default function DriverLiveGpsBar() {
  const { success, error: showError } = useToast();
  const [sharing, setSharing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Live location sharing is off. Turn on to share live tracking with customer, operator, and admin.');
  const [liveStats, setLiveStats] = useState(null);
  const watchIdRef = useRef(null);
  const lastSentAtRef = useRef(0);

  const syncPosition = useCallback(async (lat, lon, accuracy, forceToast = false) => {
    const now = Date.now();
    if (!forceToast && now - lastSentAtRef.current < 5000) {
      return;
    }
    lastSentAtRef.current = now;
    try {
      const res = await driverApi.updateMyLocation(lat, lon);
      const data = res?.data || {};
      setLiveStats({
        lat,
        lon,
        distanceKm: data.live_distance_km,
        etaMin: data.live_eta_min,
        updatedAt: new Date().toLocaleTimeString(),
      });
      setStatusMsg(
        `Sharing live GPS (${lat.toFixed(5)}, ${lon.toFixed(5)})${accuracy ? ` ±${Math.round(accuracy)}m` : ''}`
      );
      if (forceToast) {
        success('Live GPS location shared with Customer, Operator & Admin!');
      }
    } catch {
      setStatusMsg('Could not reach server to sync GPS.');
    }
  }, [success]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const toggleSharing = () => {
    if (!navigator.geolocation) {
      showError('Geolocation is not supported by your browser/device.');
      return;
    }
    if (sharing) {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setSharing(false);
      setStatusMsg('Live GPS sharing paused.');
      return;
    }

    setSharing(true);
    setStatusMsg('Acquiring live GPS signal...');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        syncPosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, false);
      },
      (geoErr) => {
        setSharing(false);
        setStatusMsg(`GPS unavailable: ${geoErr.message}`);
        showError(`GPS permission/signal error: ${geoErr.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  };

  const pingOnce = () => {
    if (!navigator.geolocation) {
      showError('Geolocation is not supported by your browser/device.');
      return;
    }
    setStatusMsg('Fetching exact GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        syncPosition(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, true);
      },
      (geoErr) => {
        showError(`GPS unavailable: ${geoErr.message}`);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  return (
    <div className={`mb-5 rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
      sharing
        ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
        : 'bg-white border-slate-200/80 text-slate-800 shadow-xs'
    }`}>
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className={`p-2 rounded-xl shrink-0 ${sharing ? 'bg-emerald-600 text-white' : 'bg-blue-50 text-blue-600'}`}>
          <Navigation size={16} className={sharing ? 'animate-pulse' : ''} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold">
              {sharing ? 'Live Driver Tracking Active' : 'Driver Live Location Broadcast'}
            </span>
            {liveStats?.etaMin != null && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                ETA {liveStats.etaMin} min · {liveStats.distanceKm ?? '—'} km
              </span>
            )}
            {liveStats?.updatedAt && (
              <span className="text-[10px] text-slate-500">Last synced {liveStats.updatedAt}</span>
            )}
          </div>
          <p className="text-[11px] text-slate-600 truncate mt-0.5">{statusMsg}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={pingOnce}
          className="btn btn-secondary btn-sm cursor-pointer"
        >
          <MapPin size={13} /> Ping Location
        </button>
        <button
          type="button"
          onClick={toggleSharing}
          className={`btn btn-sm cursor-pointer ${
            sharing ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'btn-primary'
          }`}
        >
          <Radio size={13} className={sharing ? 'animate-pulse' : ''} />
          {sharing ? 'Stop Live GPS' : 'Start Live GPS'}
        </button>
      </div>
    </div>
  );
}
