import { useState, useEffect } from 'react';
import {
  Truck, Users, RefreshCw, Award, CheckCircle, Clock,
  MapPin, Fuel, ShieldAlert, Phone, Radio
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import operatorApi from '../../services/operatorApi';

export default function OperatorFleet() {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [loading, setLoading] = useState(true);
  const [hubData, setHubData] = useState(null);
  const [activeTab, setActiveTab] = useState('drivers'); // 'drivers' | 'tankers'

  const fetchHubData = async () => {
    setLoading(true);
    try {
      const res = await operatorApi.getMyHub();
      setHubData(res.data);
    } catch (err) {
      console.error('[OperatorFleet] Failed to load fleet:', err);
      showError(err.response?.data?.detail || 'Failed to load fleet');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHubData();
  }, []);

  const op = hubData?.operator || {};
  const drivers = hubData?.drivers || [];
  const tankers = hubData?.tankers || [];

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Truck size={22} className="text-purple-600" />
            {op.zone || 'Bangalore'} Hub Fleet Management
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Commercial drivers and water tanker vehicles under your {op.zone} regional command.
          </p>
        </div>

        <button
          onClick={fetchHubData}
          disabled={loading}
          className="px-3.5 py-2 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl text-xs font-semibold text-gray-700 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh Fleet
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-gray-200 gap-6">
        <button
          onClick={() => setActiveTab('drivers')}
          className={`pb-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'drivers'
              ? 'border-purple-600 text-purple-600'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Users size={16} />
          Zone Drivers ({drivers.length})
        </button>
        <button
          onClick={() => setActiveTab('tankers')}
          className={`pb-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all cursor-pointer ${
            activeTab === 'tankers'
              ? 'border-purple-600 text-purple-600'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Truck size={16} />
          Zone Tankers ({tankers.length})
        </button>
      </div>

      {/* ── DRIVERS TAB ── */}
      {activeTab === 'drivers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {drivers.length === 0 ? (
            <div className="col-span-full bg-white rounded-xl p-8 border border-gray-200 text-center text-xs text-gray-500">
              No drivers registered yet for this hub.
            </div>
          ) : (
            drivers.map(d => (
              <div key={d.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-purple-100 text-purple-700 font-bold flex items-center justify-center text-sm">
                      {d.name?.charAt(0) || 'D'}
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 text-sm">{d.name}</h3>
                      <p className="text-[11px] font-mono text-gray-500">{d.license_number}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full capitalize ${
                      d.availability_status === 'available'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {d.availability_status.replace('_', ' ')}
                    </span>
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full ${
                      d.has_live_gps
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border border-slate-200'
                    }`}>
                      <Radio size={10} className={d.has_live_gps ? 'animate-pulse' : ''} />
                      {d.has_live_gps
                        ? `Live GPS${d.last_gps_update ? ` · ${new Date(d.last_gps_update).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`
                        : 'GPS Off'}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Experience</p>
                    <p className="font-semibold text-gray-800 mt-0.5">{d.experience_years} Years</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Rating</p>
                    <p className="font-semibold text-amber-600 mt-0.5">★ {d.rating || 5.0}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Total Deliveries</p>
                    <p className="font-semibold text-blue-600 mt-0.5">{d.total_deliveries || 0} Runs</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Zone</p>
                    <p className="font-semibold text-gray-800 mt-0.5 truncate">{d.zone || op.zone}</p>
                  </div>
                </div>

                {d.phone && (
                  <div className="mt-3 pt-2 border-t border-gray-50 flex items-center gap-1.5 text-xs text-gray-600">
                    <Phone size={13} className="text-gray-400" />
                    <span>{d.phone}</span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* ── TANKERS TAB ── */}
      {activeTab === 'tankers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tankers.length === 0 ? (
            <div className="col-span-full bg-white rounded-xl p-8 border border-gray-200 text-center text-xs text-gray-500">
              No tankers allocated yet to this hub.
            </div>
          ) : (
            tankers.map(t => (
              <div key={t.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-mono text-xs font-bold text-gray-900 bg-gray-100 px-2.5 py-1 rounded border border-gray-200">
                      {t.vehicle_number}
                    </span>
                    <p className="text-xs text-gray-500 mt-2 font-medium">Type: {t.water_type || 'Potable Water'}</p>
                  </div>
                  <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full capitalize ${
                    t.status === 'available'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}>
                    {t.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Water Capacity</p>
                    <p className="font-bold text-blue-600 mt-0.5 text-sm">{(t.capacity_litres || 0).toLocaleString()} L</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Fuel Type</p>
                    <p className="font-semibold text-gray-800 mt-0.5 capitalize">{t.fuel_type || 'Diesel'}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Hub Depot Location</p>
                    <p className="font-semibold text-gray-800 mt-0.5 truncate">{t.zone || op.zone} Depot</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

