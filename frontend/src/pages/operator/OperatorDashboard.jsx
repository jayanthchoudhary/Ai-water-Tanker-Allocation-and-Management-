import { useState, useEffect, useCallback } from 'react';
import {
  Compass, MapPin, Truck, Users, Package, Clock, AlertTriangle,
  CheckCircle, ChevronRight, Send, RefreshCw, Phone, Shield
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import operatorApi from '../../services/operatorApi';
import orderApi from '../../services/orderApi';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import Modal from '../../components/common/Modal';

export default function OperatorDashboard() {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [loading, setLoading] = useState(true);
  const [hubData, setHubData] = useState(null);

  // Dispatch Modal state
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [selectedTankerId, setSelectedTankerId] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [dispatching, setDispatching] = useState(false);

  const fetchHubData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await operatorApi.getMyHub();
      setHubData(res.data);
    } catch (err) {
      console.error('[OperatorDashboard] Failed to fetch hub data:', err);
      if (!silent) showError(err.response?.data?.detail || 'Failed to load operator hub details');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    fetchHubData(false);
    const id = setInterval(() => fetchHubData(true), 4000);
    return () => clearInterval(id);
  }, [fetchHubData]);

  const openDispatchModal = (order) => {
    setSelectedOrder(order);
    setDispatchNotes('');

    // Pre-select first online available driver if any
    const availDriver = hubData?.drivers?.find(d => d.is_online && d.availability_status === 'available');
    setSelectedDriverId(availDriver ? String(availDriver.id) : '');

    // Pre-select first available tanker with sufficient capacity
    const availTanker = hubData?.tankers?.find(
      t => t.status === 'available' && t.capacity_litres >= order.quantity_litres
    );
    setSelectedTankerId(availTanker ? String(availTanker.id) : '');
  };

  const handleConfirmDispatch = async () => {
    if (!selectedOrder) return;
    if (!selectedDriverId) {
      showError('Please select an available driver to dispatch.');
      return;
    }
    if (!selectedTankerId) {
      showError('Please select a tanker with adequate water capacity.');
      return;
    }

    setDispatching(true);
    try {
      const res = await operatorApi.assignDriver({
        order_id: selectedOrder.id,
        driver_id: Number(selectedDriverId),
        tanker_id: Number(selectedTankerId),
        notes: dispatchNotes.trim() || undefined,
      });
      success(res.data.message || 'Driver and tanker successfully dispatched!');
      setSelectedOrder(null);
      fetchHubData();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Failed to dispatch driver');
    } finally {
      setDispatching(false);
    }
  };

  const handleAutoDispatchOrder = async (orderId) => {
    setDispatching(true);
    try {
      const res = await orderApi.autoDispatchOrder(orderId);
      if (res.data?.dispatched) {
        success(res.data?.message || 'Driver & tanker automatically assigned!');
      } else {
        showError(res.data?.message || 'No free drivers currently available.');
      }
      fetchHubData();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Auto-dispatch failed');
    } finally {
      setDispatching(false);
    }
  };

  if (loading && !hubData) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <RefreshCw size={28} className="animate-spin text-purple-600 mx-auto mb-2" />
          <p className="text-sm text-gray-500 font-medium">Loading Regional Hub...</p>
        </div>
      </div>
    );
  }

  const op = hubData?.operator || {};
  const kpis = hubData?.kpis || {};
  const orders = hubData?.orders || [];
  const drivers = hubData?.drivers || [];
  const tankers = hubData?.tankers || [];

  const pendingOrders = orders.filter(o => o.status === 'pending' || o.status === 'confirmed');
  const activeOrders = orders.filter(o => o.status === 'allocated' || o.status === 'in_transit');

  return (
    <div className="space-y-6">
      {/* ── Regional Hub Header Card ── */}
      <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-navy-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 opacity-10 pointer-events-none flex items-center pr-8">
          <Compass size={220} />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3.5 bg-white/10 rounded-2xl backdrop-blur-sm border border-white/20">
              <Compass size={32} className="text-purple-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-purple-500/30 text-purple-200 border border-purple-400/30">
                  Regional Operating Hub
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  ● Active Hub
                </span>
              </div>
              <h1 className="text-2xl font-bold text-white mt-1">
                {op.zone || 'Bangalore'} Regional Hub
              </h1>
              <p className="text-sm text-purple-200/90 mt-0.5 flex items-center gap-1.5 flex-wrap">
                <MapPin size={14} className="text-purple-300 shrink-0" />
                <span>{op.hub_address || `${op.zone || 'Bangalore'} Hub Depot`}</span>
                <span className="text-purple-300/60">•</span>
                <span>City: {op.city || 'Bangalore'}</span>
                <span className="text-purple-300/60">•</span>
                <span>Radius: {op.operating_radius_km || 15} km</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => fetchHubData(false)}
              disabled={loading}
              className="px-3.5 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer backdrop-blur-sm border border-white/15"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Refresh Hub
            </button>
          </div>
        </div>
      </div>

      {/* ── KPI Summary Cards ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Awaiting Dispatch</p>
            <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
              <Clock size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">{kpis.pending_dispatch ?? 0}</p>
          <p className="text-[11px] text-amber-600 mt-0.5 font-medium">Orders routed from Admin</p>
        </div>

        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Active Deliveries</p>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
              <Truck size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">{kpis.active_deliveries ?? 0}</p>
          <p className="text-[11px] text-blue-600 mt-0.5 font-medium">Tankers on the road</p>
        </div>

        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Completed Deliveries</p>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
              <CheckCircle size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">{kpis.completed_deliveries ?? 0}</p>
          <p className="text-[11px] text-emerald-600 mt-0.5 font-medium">Fulfilled successfully</p>
        </div>

        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Hub Fleet Readiness</p>
            <div className="p-2 bg-purple-50 text-purple-600 rounded-lg">
              <Users size={18} />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {kpis.available_drivers ?? 0} <span className="text-sm font-normal text-gray-500">/ {kpis.total_drivers ?? 0}</span>
          </p>
          <p className="text-[11px] text-purple-600 mt-0.5 font-medium">
            {kpis.available_tankers ?? 0} tankers available
          </p>
        </div>
      </div>

      {/* ── Section 1: Orders Awaiting Driver Dispatch ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <Package size={18} className="text-purple-600" />
              Incoming Zone Orders Awaiting Driver Dispatch
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              These orders have been assigned by Admin to your {op.zone} hub. Allocate a driver and tanker below to start fulfillment.
            </p>
          </div>
          <span className="px-2.5 py-1 bg-purple-50 text-purple-700 text-xs font-bold rounded-lg border border-purple-200">
            {pendingOrders.length} Pending
          </span>
        </div>

        {pendingOrders.length === 0 ? (
          <div className="p-8 text-center">
            <CheckCircle size={36} className="text-emerald-500 mx-auto mb-2 opacity-80" />
            <p className="text-sm font-semibold text-gray-800">All caught up!</p>
            <p className="text-xs text-gray-500 mt-0.5">No unallocated orders waiting in {op.zone} zone right now.</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {pendingOrders.map(order => (
              <div key={order.id} className="p-4 sm:p-5 hover:bg-gray-50/70 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-gray-900 bg-gray-100 px-2 py-0.5 rounded">
                      ORD-2026-{String(order.id).padStart(3, '0')}
                    </span>
                    <PriorityBadge priority={order.priority} />
                    <StatusBadge status={order.status} />
                    {order.is_emergency && (
                      <span className="px-2 py-0.5 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold rounded-full flex items-center gap-1">
                        <AlertTriangle size={12} /> Emergency
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-sm">
                    <span className="font-semibold text-gray-900">{order.customer_name}</span>
                    <span className="text-gray-400">•</span>
                    <span className="font-bold text-blue-600">{(order.quantity_litres || 0).toLocaleString()} Litres</span>
                    <span className="text-gray-400">•</span>
                    <span className="capitalize text-gray-600 text-xs">{order.purpose}</span>
                  </div>

                  <p className="text-xs text-gray-600 flex items-center gap-1">
                    <MapPin size={13} className="text-gray-400 shrink-0" />
                    <span className="truncate">{order.delivery_location?.address || 'Bangalore Address on record'}</span>
                  </p>

                  {order.special_notes && (
                    <p className="text-[11px] text-gray-500 italic bg-gray-50 p-1.5 rounded border border-gray-100 line-clamp-2">
                      Notes: {order.special_notes}
                    </p>
                  )}
                </div>

                <div className="shrink-0 flex items-center gap-2">
                  <button
                    onClick={() => handleAutoDispatchOrder(order.id)}
                    disabled={dispatching}
                    className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm hover:shadow cursor-pointer"
                  >
                    <Send size={14} />
                    Auto-Assign
                  </button>
                  <button
                    onClick={() => openDispatchModal(order)}
                    className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Manual
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Section 2: In-Progress / Dispatched Deliveries ── */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <Truck size={18} className="text-blue-600" />
              Active In-Progress Deliveries ({op.zone})
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">Deliveries currently allocated or en route to customer destinations</p>
          </div>
          <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-bold rounded-lg border border-blue-200">
            {activeOrders.length} Active
          </span>
        </div>

        {activeOrders.length === 0 ? (
          <div className="p-6 text-center text-gray-500 text-xs">
            No active deliveries in transit right now. Dispatched orders will show here in real-time.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-600 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer &amp; Location</th>
                  <th className="px-4 py-3">Quantity</th>
                  <th className="px-4 py-3">Assigned Driver</th>
                  <th className="px-4 py-3">Assigned Tanker</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {activeOrders.map(o => (
                  <tr key={o.id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-3 font-mono font-bold text-gray-900">
                      ORD-2026-{String(o.id).padStart(3, '0')}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-gray-900">{o.customer_name}</p>
                      <p className="text-[11px] text-gray-500 truncate max-w-xs">{o.delivery_location?.address || 'Bangalore'}</p>
                    </td>
                    <td className="px-4 py-3 font-bold text-blue-600">
                      {(o.quantity_litres || 0).toLocaleString()} L
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-medium text-gray-900">
                        <Users size={14} className="text-gray-400" />
                        <span>{o.allocation?.driver_name || 'Driver Assigned'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono bg-gray-100 px-2 py-0.5 rounded font-semibold text-gray-800">
                        {o.allocation?.tanker_number || `TK-${o.allocation?.tanker_id || '001'}`}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Section 3: Zone Drivers & Fleet Snapshot ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Drivers */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
              <Users size={16} className="text-emerald-600" />
              Drivers under {op.zone} Hub
            </h3>
            <span className="text-xs text-gray-500 font-medium">{drivers.length} Total</span>
          </div>

          {drivers.length === 0 ? (
            <p className="text-xs text-gray-400 italic py-3 text-center">No drivers registered yet for this hub.</p>
          ) : (
            <div className="space-y-2">
              {drivers.map(d => (
                <div key={d.id} className="p-2.5 rounded-lg border border-gray-100 bg-gray-50/50 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-gray-900">{d.name}</p>
                    <p className="text-[10px] text-gray-500 font-mono">Lic: {d.license_number} • {d.experience_years} yrs exp</p>
                  </div>
                  <div className="text-right">
                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full capitalize ${
                      !d.is_online
                        ? 'bg-slate-200 text-slate-700'
                        : d.availability_status === 'available'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {!d.is_online ? '● Offline' : `● Online · ${d.availability_status.replace('_', ' ')}`}
                    </span>
                    <p className="text-[10px] text-gray-400 mt-0.5">{d.total_deliveries} deliveries</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Tankers */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
              <Truck size={16} className="text-blue-600" />
              Tankers under {op.zone} Hub
            </h3>
            <span className="text-xs text-gray-500 font-medium">{tankers.length} Total</span>
          </div>

          {tankers.length === 0 ? (
            <p className="text-xs text-gray-400 italic py-3 text-center">No tankers allocated yet to this hub.</p>
          ) : (
            <div className="space-y-2">
              {tankers.map(t => (
                <div key={t.id} className="p-2.5 rounded-lg border border-gray-100 bg-gray-50/50 flex items-center justify-between">
                  <div>
                    <span className="font-mono text-xs font-bold text-gray-900 bg-white px-2 py-0.5 rounded border border-gray-200">
                      {t.vehicle_number}
                    </span>
                    <p className="text-[10px] text-gray-500 mt-0.5">Fuel: {t.fuel_type || 'Diesel'}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-blue-600">{(t.capacity_litres || 0).toLocaleString()} L</span>
                    <div>
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full capitalize ${
                        t.status === 'available'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}>
                        {t.status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Driver & Tanker Dispatch Modal ── */}
      {selectedOrder && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedOrder(null)}
          title={`Dispatch Order ORD-2026-${String(selectedOrder.id).padStart(3, '0')}`}
          size="md"
        >
          <div className="space-y-4">
            {/* Order Brief */}
            <div className="bg-purple-50 p-3.5 rounded-xl border border-purple-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-900">{selectedOrder.customer_name}</span>
                <span className="text-xs font-bold text-blue-700">{(selectedOrder.quantity_litres || 0).toLocaleString()} Litres</span>
              </div>
              <p className="text-xs text-purple-800 flex items-center gap-1">
                <MapPin size={13} className="text-purple-600 shrink-0" />
                <span>{selectedOrder.delivery_location?.address || 'Bangalore Address on record'}</span>
              </p>
              <div className="flex items-center gap-2 text-[11px] pt-1 border-t border-purple-200/60">
                <span className="text-purple-900 font-semibold">Priority:</span>
                <PriorityBadge priority={selectedOrder.priority} />
                {selectedOrder.is_emergency && (
                  <span className="text-rose-600 font-bold">● Emergency Order</span>
                )}
              </div>
            </div>

            {/* Select Driver */}
            <div>
              <label className="form-label text-xs font-bold text-gray-900">
                Assign Driver ({op.zone} Hub) *
              </label>
              <select
                className="form-select w-full border border-gray-300 rounded-lg p-2.5 text-xs bg-white font-medium text-gray-900"
                value={selectedDriverId}
                onChange={e => setSelectedDriverId(e.target.value)}
              >
                <option value="">-- Choose Commercial Driver --</option>
                {drivers.map(d => {
                  const isAvail = Boolean(d.is_online) && d.availability_status === 'available';
                  return (
                    <option key={d.id} value={d.id} disabled={!isAvail}>
                      {d.name} ({d.license_number}) — {d.is_online ? `Online · ${d.availability_status.replace('_', ' ')}` : 'Offline'} {d.total_deliveries ? `[${d.total_deliveries} runs]` : ''} {!isAvail ? '(Unavailable)' : '✓ Available'}
                    </option>
                  );
                })}
              </select>
              {drivers.filter(d => d.is_online && d.availability_status === 'available').length === 0 && (
                <p className="text-[11px] text-rose-600 font-medium mt-1">
                  ⚠ All hub drivers are currently on delivery or off duty.
                </p>
              )}
            </div>

            {/* Select Tanker */}
            <div>
              <label className="form-label text-xs font-bold text-gray-900">
                Assign Tanker Vehicle (Capacity &gt;= {(selectedOrder.quantity_litres || 0).toLocaleString()} L) *
              </label>
              <select
                className="form-select w-full border border-gray-300 rounded-lg p-2.5 text-xs bg-white font-medium text-gray-900"
                value={selectedTankerId}
                onChange={e => setSelectedTankerId(e.target.value)}
              >
                <option value="">-- Choose Water Tanker --</option>
                {tankers.map(t => {
                  const hasCap = t.capacity_litres >= selectedOrder.quantity_litres;
                  const isAvail = t.status === 'available';
                  const canSelect = hasCap && isAvail;
                  return (
                    <option key={t.id} value={t.id} disabled={!canSelect}>
                      {t.vehicle_number} — {(t.capacity_litres || 0).toLocaleString()} L ({t.status.replace('_', ' ')}) {!hasCap ? '(Too small)' : !isAvail ? '(In Transit)' : '✓ Ready'}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Operator Notes */}
            <div>
              <label className="form-label text-xs font-bold text-gray-900">
                Dispatch Instructions / Driver Notes (Optional)
              </label>
              <textarea
                rows={2}
                className="form-textarea w-full border border-gray-300 rounded-lg p-2.5 text-xs"
                placeholder="e.g. Priority dispatch from Chandapura depot. Contact security upon arrival."
                value={dispatchNotes}
                onChange={e => setDispatchNotes(e.target.value)}
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="btn btn-secondary text-xs px-4 py-2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={dispatching || !selectedDriverId || !selectedTankerId}
                onClick={handleConfirmDispatch}
                className="btn btn-primary text-xs px-5 py-2 flex items-center gap-1.5 cursor-pointer bg-purple-600 hover:bg-purple-700"
              >
                {dispatching ? 'Dispatching...' : <><Send size={14} /> Confirm Dispatch</>}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

