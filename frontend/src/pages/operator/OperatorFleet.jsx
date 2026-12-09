import { useState, useEffect, useCallback } from 'react';
import {
  Truck, Users, RefreshCw, Phone, Radio, Plus, Edit3, UserCheck, Lock,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import Modal from '../../components/common/Modal';
import operatorApi from '../../services/operatorApi';
import tankerApi from '../../services/tankerApi';

const EMPTY_TANKER_FORM = {
  vehicle_number: '',
  capacity_litres: 10000,
  fuel_type: 'diesel',
  status: 'available',
  assigned_driver_id: '',
  manufacture_year: new Date().getFullYear(),
  notes: '',
};

export default function OperatorFleet({ initialTab = 'drivers' }) {
  const { success, error: showError } = useToast();

  const [loading, setLoading] = useState(true);
  const [hubData, setHubData] = useState(null);
  const [activeTab, setActiveTab] = useState(initialTab);
  const [driverFilter, setDriverFilter] = useState('all'); // 'all' | 'online' | 'offline'
  const [showModal, setShowModal] = useState(false);
  const [editingTanker, setEditingTanker] = useState(null);
  const [saving, setSaving] = useState(false);
  const [tankerForm, setTankerForm] = useState(EMPTY_TANKER_FORM);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const fetchHubData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await operatorApi.getMyHub();
      setHubData(res.data);
    } catch (err) {
      console.error('[OperatorFleet] Failed to load fleet:', err);
      if (!silent) showError(err.response?.data?.detail || 'Failed to load fleet');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    fetchHubData(false);
    const id = setInterval(() => fetchHubData(true), 4000);
    return () => clearInterval(id);
  }, [fetchHubData]);

  const op = hubData?.operator || {};
  const kpis = hubData?.kpis || {};
  const drivers = hubData?.drivers || [];
  const tankers = hubData?.tankers || [];
  const availDrivers = kpis.available_drivers ?? drivers.filter(d => d.is_online && d.availability_status === 'available').length;
  const onlineDriversCount = kpis.online_drivers ?? drivers.filter(d => d.is_online).length;
  const offlineDrivers = kpis.offline_drivers ?? (drivers.length - onlineDriversCount);
  const availTankers = kpis.available_tankers ?? tankers.filter(t => t.status === 'available').length;
  const totalCapacity = kpis.total_capacity_litres ?? tankers.reduce((acc, t) => acc + (t.capacity_litres || 0), 0);

  const visibleDrivers = drivers.filter((d) => {
    if (driverFilter === 'online') return Boolean(d.is_online);
    if (driverFilter === 'offline') return !d.is_online;
    return true;
  });

  // Drivers eligible for tanker assignment: strictly ONLINE AND not already locked to another tanker today
  const selectableDriversForModal = drivers.filter((d) => {
    if (!d.is_online) return false;
    if (!d.assigned_tanker_id) return true;
    return editingTanker && d.assigned_tanker_id === editingTanker.id;
  });

  const openAddTanker = () => {
    setEditingTanker(null);
    setTankerForm(EMPTY_TANKER_FORM);
    setShowModal(true);
  };

  const openEditTanker = (t) => {
    setEditingTanker(t);
    setTankerForm({
      vehicle_number: t.vehicle_number || '',
      capacity_litres: t.capacity_litres || 10000,
      fuel_type: t.fuel_type || 'diesel',
      status: t.status || 'available',
      assigned_driver_id: t.assigned_driver_id ? String(t.assigned_driver_id) : '',
      manufacture_year: t.manufacture_year || new Date().getFullYear(),
      notes: t.notes || '',
    });
    setShowModal(true);
  };

  const handleSaveTanker = async (e) => {
    e.preventDefault();
    if (!tankerForm.vehicle_number.trim()) {
      showError('Vehicle registration number is required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        vehicle_number: tankerForm.vehicle_number.trim().toUpperCase(),
        capacity_litres: Number(tankerForm.capacity_litres) || 10000,
        fuel_type: tankerForm.fuel_type || 'diesel',
        status: tankerForm.status || 'available',
        assigned_driver_id: tankerForm.assigned_driver_id ? Number(tankerForm.assigned_driver_id) : null,
        manufacture_year: tankerForm.manufacture_year ? Number(tankerForm.manufacture_year) : null,
        notes: tankerForm.notes?.trim() || null,
      };
      if (editingTanker) {
        await tankerApi.update(editingTanker.id, payload);
        success(`Tanker ${payload.vehicle_number} updated!`);
      } else {
        await tankerApi.create(payload);
        success(`Tanker ${payload.vehicle_number} added to ${op.zone || 'hub'} fleet!`);
        setActiveTab('tankers');
      }
      setShowModal(false);
      await fetchHubData();
    } catch (err) {
      showError(err.response?.data?.detail || 'Failed to save tanker details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Truck size={22} className="text-purple-600" />
            {op.zone || 'Regional'} Hub {activeTab === 'tankers' ? 'Tanker Management' : 'Fleet Management'}
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Register hub water tankers, assign drivers, and monitor readiness under {op.zone || 'your'} command.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={openAddTanker}
            className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
          >
            <Plus size={14} /> Add Tanker
          </button>
          <button
            type="button"
            onClick={() => fetchHubData(false)}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl text-xs font-semibold text-gray-700 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Per-Hub Availability Counts */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Hub Tankers Available</p>
            <p className="text-xl font-extrabold text-gray-900 mt-0.5">
              {availTankers} <span className="text-xs font-medium text-gray-500">/ {tankers.length} total</span>
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-purple-50 text-purple-600">
            <Truck size={20} />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Online Drivers Available</p>
            <p className="text-xl font-extrabold text-gray-900 mt-0.5">
              {availDrivers} <span className="text-xs font-medium text-gray-500">/ {drivers.length} total</span>
            </p>
            <p className="text-[10px] text-gray-500 mt-0.5">
              {onlineDriversCount} online · {offlineDrivers} offline
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
            <Users size={20} />
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Hub Fleet Capacity</p>
            <p className="text-xl font-extrabold text-blue-700 mt-0.5">
              {totalCapacity.toLocaleString()} L
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 font-bold text-xs">
            {op.zone || 'Hub'}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-gray-200 gap-6">
        <button
          type="button"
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
          type="button"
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
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setDriverFilter('all')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${driverFilter === 'all' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600'}`}
              >
                All Drivers ({drivers.length})
              </button>
              <button
                type="button"
                onClick={() => setDriverFilter('online')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${driverFilter === 'online' ? 'bg-emerald-600 text-white shadow-xs' : 'text-gray-600'}`}
              >
                Online ({onlineDriversCount})
              </button>
              <button
                type="button"
                onClick={() => setDriverFilter('offline')}
                className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${driverFilter === 'offline' ? 'bg-slate-700 text-white shadow-xs' : 'text-gray-600'}`}
              >
                Offline ({offlineDrivers})
              </button>
            </div>
            <span className="text-[11px] text-gray-500">
              Only <strong>Online</strong> drivers can be assigned to tankers.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleDrivers.length === 0 ? (
              <div className="col-span-full bg-white rounded-xl p-8 border border-gray-200 text-center text-xs text-gray-500">
                {drivers.length === 0
                  ? <>No drivers registered yet for <strong>{op.zone || 'this'}</strong> hub.</>
                  : `No ${driverFilter} drivers in this hub right now.`}
              </div>
            ) : (
              visibleDrivers.map(d => (
                <div key={d.id} className={`bg-white rounded-xl border p-4 shadow-sm hover:shadow-md transition-shadow ${
                  d.is_online ? 'border-emerald-200/80' : 'border-gray-200 opacity-85'
                }`}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-full font-bold flex items-center justify-center text-sm ${
                        d.is_online ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                      }`}>
                        {d.name?.charAt(0) || 'D'}
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-900 text-sm">{d.name}</h3>
                        <p className="text-[11px] font-mono text-gray-500">{d.license_number}</p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                        d.is_online
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-200 text-slate-700'
                      }`}>
                        ● {d.is_online ? 'Online' : 'Offline'}
                      </span>
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full capitalize ${
                        !d.is_online
                          ? 'bg-slate-100 text-slate-500'
                          : d.availability_status === 'available'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}>
                        {!d.is_online ? 'Unavailable' : d.availability_status.replace('_', ' ')}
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
                      <p className="text-[10px] text-gray-400 uppercase font-semibold">Tanker Today</p>
                      <p className="font-semibold text-purple-700 mt-0.5 truncate">
                        {d.assigned_tanker_vehicle || 'Unassigned'}
                      </p>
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
        </div>
      )}

      {/* ── TANKERS TAB ── */}
      {activeTab === 'tankers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tankers.length === 0 ? (
            <div className="col-span-full bg-white rounded-xl p-8 border border-gray-200 text-center space-y-3">
              <p className="text-xs text-gray-500">
                No tankers registered yet for <strong>{op.zone || 'this'}</strong> hub. Add a tanker so automated dispatch can assign it to incoming orders.
              </p>
              <button
                type="button"
                onClick={openAddTanker}
                className="btn btn-primary btn-sm inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} /> Add First Hub Tanker
              </button>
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
                  <div className="flex items-center gap-1.5">
                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full capitalize ${
                      t.status === 'available'
                        ? 'bg-emerald-100 text-emerald-800'
                        : t.status === 'in_transit'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {(t.status || 'available').replace('_', ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditTanker(t)}
                      className="p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 cursor-pointer"
                      title="Edit tanker or assign driver"
                    >
                      <Edit3 size={13} />
                    </button>
                  </div>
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
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Hub Depot</p>
                    <p className="font-semibold text-gray-800 mt-0.5 truncate">{t.zone || op.zone} Depot</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-gray-400 uppercase font-semibold">Assigned Driver Today</p>
                    <p className="font-semibold text-gray-800 mt-0.5 truncate flex items-center gap-1">
                      {t.is_driver_locked_today ? (
                        <Lock size={12} className="text-purple-600 shrink-0" />
                      ) : (
                        <UserCheck size={12} className={t.driver_name ? 'text-emerald-600 shrink-0' : 'text-gray-300 shrink-0'} />
                      )}
                      {t.driver_name || 'Unassigned'}
                    </p>
                    {t.is_driver_locked_today && (
                      <span className="inline-block mt-1 text-[9px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                        Locked Today
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ── ADD / EDIT TANKER MODAL ── */}
      {showModal && (
        <Modal
          isOpen={true}
          onClose={() => setShowModal(false)}
          title={editingTanker ? `Edit Tanker ${editingTanker.vehicle_number}` : `Add Tanker to ${op.zone || 'Hub'} Fleet`}
          size="md"
        >
          <form onSubmit={handleSaveTanker} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="form-label font-semibold">Vehicle Number *</label>
                <input
                  type="text"
                  required
                  className="form-input font-mono uppercase"
                  placeholder="e.g., KA01WT1001"
                  value={tankerForm.vehicle_number}
                  onChange={e => setTankerForm(f => ({ ...f, vehicle_number: e.target.value }))}
                />
              </div>
              <div>
                <label className="form-label font-semibold">Capacity (Litres) *</label>
                <input
                  type="number"
                  required
                  min={1000}
                  step={500}
                  className="form-input"
                  value={tankerForm.capacity_litres}
                  onChange={e => setTankerForm(f => ({ ...f, capacity_litres: e.target.value }))}
                />
              </div>
              <div>
                <label className="form-label font-semibold">Fuel Type</label>
                <select
                  className="form-select"
                  value={tankerForm.fuel_type}
                  onChange={e => setTankerForm(f => ({ ...f, fuel_type: e.target.value }))}
                >
                  <option value="diesel">Diesel</option>
                  <option value="cng">CNG</option>
                  <option value="electric">Electric</option>
                </select>
              </div>
              <div>
                <label className="form-label font-semibold">Status</label>
                <select
                  className="form-select"
                  value={tankerForm.status}
                  onChange={e => setTankerForm(f => ({ ...f, status: e.target.value }))}
                >
                  <option value="available">Available</option>
                  <option value="under_maintenance">Under Maintenance</option>
                  <option value="retired">Retired</option>
                </select>
              </div>
              <div>
                <label className="form-label font-semibold">
                  Assigned Online Driver (1 per Tanker / Locked for Today)
                </label>
                {editingTanker?.is_driver_locked_today ? (
                  <div className="p-2.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-800 text-[11px] font-semibold flex items-center gap-1.5">
                    <Lock size={13} className="shrink-0" />
                    Locked to {editingTanker.driver_name} for today ({editingTanker.driver_assigned_date}). Resets tomorrow.
                  </div>
                ) : (
                  <select
                    className="form-select"
                    value={tankerForm.assigned_driver_id}
                    onChange={e => setTankerForm(f => ({ ...f, assigned_driver_id: e.target.value }))}
                  >
                    <option value="">-- Unassigned (Auto-Assign Available Online Driver) --</option>
                    {selectableDriversForModal.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name} · Online ({d.availability_status.replace('_', ' ')})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="form-label font-semibold">Manufacture Year</label>
                <input
                  type="number"
                  min={2005}
                  max={2030}
                  className="form-input"
                  value={tankerForm.manufacture_year}
                  onChange={e => setTankerForm(f => ({ ...f, manufacture_year: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <label className="form-label font-semibold">Notes (Optional)</label>
              <textarea
                className="form-textarea"
                rows={2}
                placeholder="Water quality certification, depot bay, or service notes..."
                value={tankerForm.notes}
                onChange={e => setTankerForm(f => ({ ...f, notes: e.target.value }))}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="btn btn-secondary btn-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn btn-primary btn-sm cursor-pointer"
              >
                {saving ? 'Saving...' : (editingTanker ? 'Save Changes' : 'Create Tanker')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
