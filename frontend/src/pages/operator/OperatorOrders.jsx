import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Search, Filter, Package, Send, RefreshCw, MapPin,
  AlertTriangle, Users, Truck, Eye, CheckCircle2
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import operatorApi from '../../services/operatorApi';
import orderApi from '../../services/orderApi';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import Modal from '../../components/common/Modal';

export default function OperatorOrders() {
  const { user } = useAuth();
  const { success, error: showError } = useToast();

  const [loading, setLoading] = useState(true);
  const [hubData, setHubData] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Modals
  const [selectedOrder, setSelectedOrder] = useState(null); // for dispatch
  const [viewOrder, setViewOrder] = useState(null); // for details inspection
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [selectedTankerId, setSelectedTankerId] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [autoDispatching, setAutoDispatching] = useState(false);

  const fetchHubData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await operatorApi.getMyHub();
      setHubData(res.data);
    } catch (err) {
      console.error('[OperatorOrders] Failed to fetch:', err);
      if (!silent) showError(err.response?.data?.detail || 'Failed to load hub orders');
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
  const orders = hubData?.orders || [];
  const drivers = hubData?.drivers || [];
  const tankers = hubData?.tankers || [];

  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      const matchSearch =
        !search ||
        o.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
        o.special_notes?.toLowerCase().includes(search.toLowerCase()) ||
        String(o.id).includes(search) ||
        o.delivery_location?.address?.toLowerCase().includes(search.toLowerCase());

      const matchStatus = !statusFilter || o.status === statusFilter;
      const matchPriority = !priorityFilter || o.priority === priorityFilter;

      return matchSearch && matchStatus && matchPriority;
    });
  }, [orders, search, statusFilter, priorityFilter]);

  const openDispatchModal = (order) => {
    setSelectedOrder(order);
    setDispatchNotes('');

    const availDriver = drivers.find(d => d.availability_status === 'available');
    setSelectedDriverId(availDriver ? String(availDriver.id) : '');

    const availTanker = tankers.find(
      t => t.status === 'available' && t.capacity_litres >= order.quantity_litres
    );
    setSelectedTankerId(availTanker ? String(availTanker.id) : '');
  };

  const handleConfirmDispatch = async () => {
    if (!selectedOrder) return;
    if (!selectedDriverId) {
      showError('Please select a driver to dispatch.');
      return;
    }
    if (!selectedTankerId) {
      showError('Please select a tanker vehicle.');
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
      success(res.data.message || 'Driver dispatched successfully!');
      setSelectedOrder(null);
      fetchHubData();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Failed to dispatch');
    } finally {
      setDispatching(false);
    }
  };

  const handleAutoDispatchOrder = async (orderId) => {
    setAutoDispatching(true);
    try {
      const res = await orderApi.autoDispatchOrder(orderId);
      if (res.data?.dispatched) {
        success(res.data?.message || 'Driver & tanker automatically assigned!');
      } else {
        showError(res.data?.message || 'All compatible drivers are currently busy.');
      }
      fetchHubData();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Auto-assign failed');
    } finally {
      setAutoDispatching(false);
    }
  };

  const handleAutoDispatchAll = async () => {
    setAutoDispatching(true);
    try {
      const res = await orderApi.autoDispatchAll();
      success(res.data?.message || 'Hub queue auto-processed.');
      fetchHubData();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Failed to auto-dispatch hub queue');
    } finally {
      setAutoDispatching(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Package size={22} className="text-purple-600" />
            {op.zone || 'Bangalore'} Zone Water Orders
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Automated Pipeline Active — incoming zone orders auto-match your hub and auto-assign available drivers.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={handleAutoDispatchAll}
            disabled={autoDispatching}
            className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-60"
          >
            <Send size={13} className={autoDispatching ? 'animate-pulse' : ''} />
            {autoDispatching ? 'Assigning...' : 'Auto-Assign Waiting'}
          </button>
          <button
            onClick={() => fetchHubData(false)}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-gray-200 hover:bg-gray-50 rounded-xl text-xs font-semibold text-gray-700 flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            className="form-input pl-9 text-xs w-full"
            placeholder="Search customer, address, order ID..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            className="form-select text-xs border border-gray-300 rounded-lg p-2 bg-white text-gray-700"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending Dispatch</option>
            <option value="allocated">Allocated</option>
            <option value="in_transit">In Transit</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            className="form-select text-xs border border-gray-300 rounded-lg p-2 bg-white text-gray-700"
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
          >
            <option value="">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="normal">Normal</option>
            <option value="low">Low</option>
          </select>

          {(search || statusFilter || priorityFilter) && (
            <button
              onClick={() => { setSearch(''); setStatusFilter(''); setPriorityFilter(''); }}
              className="text-xs text-purple-600 hover:underline font-semibold px-2 cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading && !hubData ? (
          <div className="p-8 text-center text-xs text-gray-500">
            <RefreshCw size={22} className="animate-spin text-purple-600 mx-auto mb-2" />
            Loading zone orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-10 text-center">
            <Package size={36} className="text-gray-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-gray-700">No matching orders found</p>
            <p className="text-xs text-gray-400 mt-0.5">
              {search || statusFilter || priorityFilter ? 'Try clearing your search filters.' : 'Orders routed to your zone will appear here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Volume</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assigned Fleet</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredOrders.map(o => (
                  <tr key={o.id} className="hover:bg-gray-50/70 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold text-gray-900">
                      ORD-2026-{String(o.id).padStart(3, '0')}
                    </td>
                    <td className="px-4 py-3 font-semibold text-gray-900">
                      {o.customer_name}
                    </td>
                    <td className="px-4 py-3 max-w-xs">
                      <p className="truncate text-gray-700">{o.delivery_location?.address || 'Bangalore'}</p>
                      <p className="text-[10px] text-gray-400">{o.delivery_location?.area || op.zone}</p>
                    </td>
                    <td className="px-4 py-3 font-bold text-blue-600 whitespace-nowrap">
                      {(o.quantity_litres || 0).toLocaleString()} L
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <PriorityBadge priority={o.priority} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {o.allocation ? (
                        <div className="text-[11px] space-y-0.5">
                          <p className="font-semibold text-gray-900 flex items-center gap-1">
                            <Users size={12} className="text-gray-400" />
                            {o.allocation.driver_name || 'Driver Assigned'}
                          </p>
                          <p className="text-[10px] text-gray-500 font-mono flex items-center gap-1">
                            <Truck size={12} className="text-gray-400" />
                            {o.allocation.tanker_number || `Tanker #${o.allocation.tanker_id}`}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[11px] text-amber-600 font-medium italic">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => setViewOrder(o)}
                          title="View Details"
                          className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye size={15} />
                        </button>

                        {(o.status === 'pending' || o.status === 'confirmed') && (
                          <>
                            <button
                              onClick={() => handleAutoDispatchOrder(o.id)}
                              disabled={autoDispatching}
                              className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
                              title="Automatically assign best available driver & tanker"
                            >
                              <Send size={12} /> Auto-Assign
                            </button>
                            <button
                              onClick={() => openDispatchModal(o)}
                              className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                              title="Manual override"
                            >
                              Override
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── View Details Modal ── */}
      {viewOrder && (
        <Modal
          isOpen={true}
          onClose={() => setViewOrder(null)}
          title={`Order ORD-2026-${String(viewOrder.id).padStart(3, '0')} Details`}
          size="md"
        >
          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-100">
              <div>
                <p className="text-gray-400 text-[10px] uppercase font-bold">Customer</p>
                <p className="font-bold text-gray-900 text-sm mt-0.5">{viewOrder.customer_name}</p>
              </div>
              <div>
                <p className="text-gray-400 text-[10px] uppercase font-bold">Quantity Required</p>
                <p className="font-bold text-blue-600 text-sm mt-0.5">{(viewOrder.quantity_litres || 0).toLocaleString()} Litres</p>
              </div>
              <div>
                <p className="text-gray-400 text-[10px] uppercase font-bold">Status</p>
                <div className="mt-1"><StatusBadge status={viewOrder.status} /></div>
              </div>
              <div>
                <p className="text-gray-400 text-[10px] uppercase font-bold">Priority</p>
                <div className="mt-1"><PriorityBadge priority={viewOrder.priority} /></div>
              </div>
            </div>

            <div>
              <p className="text-gray-400 text-[10px] uppercase font-bold mb-1">Destination Address</p>
              <div className="p-2.5 bg-purple-50/70 rounded-lg border border-purple-100 flex items-start gap-2">
                <MapPin size={15} className="text-purple-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-purple-900">{viewOrder.delivery_location?.address || 'Bangalore Address on record'}</p>
                  <p className="text-[11px] text-purple-700/80 mt-0.5">Zone: {viewOrder.zone || op.zone}</p>
                </div>
              </div>
            </div>

            {viewOrder.allocation && (
              <div>
                <p className="text-gray-400 text-[10px] uppercase font-bold mb-1">Dispatched Fleet Assignment</p>
                <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-100 space-y-1">
                  <p className="font-semibold text-blue-900 flex items-center gap-1.5">
                    <Users size={14} className="text-blue-600" />
                    Driver: {viewOrder.allocation.driver_name || 'Driver Assigned'}
                  </p>
                  <p className="font-semibold text-blue-900 flex items-center gap-1.5 font-mono">
                    <Truck size={14} className="text-blue-600" />
                    Tanker: {viewOrder.allocation.tanker_number || `Tanker #${viewOrder.allocation.tanker_id}`}
                  </p>
                </div>
              </div>
            )}

            {viewOrder.special_notes && (
              <div>
                <p className="text-gray-400 text-[10px] uppercase font-bold mb-1">Notes / Instructions</p>
                <p className="p-2.5 bg-gray-50 rounded-lg border border-gray-100 text-gray-700">
                  {viewOrder.special_notes}
                </p>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setViewOrder(null)}
                className="btn btn-secondary text-xs px-4 py-2 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Dispatch Modal ── */}
      {selectedOrder && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedOrder(null)}
          title={`Dispatch Order ORD-2026-${String(selectedOrder.id).padStart(3, '0')}`}
          size="md"
        >
          <div className="space-y-4">
            <div className="bg-purple-50 p-3.5 rounded-xl border border-purple-200 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-900">{selectedOrder.customer_name}</span>
                <span className="text-xs font-bold text-blue-700">{(selectedOrder.quantity_litres || 0).toLocaleString()} Litres</span>
              </div>
              <p className="text-xs text-purple-800 flex items-center gap-1">
                <MapPin size={13} className="text-purple-600 shrink-0" />
                <span>{selectedOrder.delivery_location?.address || 'Bangalore Address on record'}</span>
              </p>
            </div>

            <div>
              <label className="form-label text-xs font-bold text-gray-900">Assign Driver *</label>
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
                      {d.name} ({d.license_number}) — {d.is_online ? `Online · ${d.availability_status.replace('_', ' ')}` : 'Offline'} {!isAvail ? '(Unavailable)' : '✓ Available'}
                    </option>
                  );
                })}
              </select>
            </div>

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

            <div>
              <label className="form-label text-xs font-bold text-gray-900">Dispatch Instructions (Optional)</label>
              <textarea
                rows={2}
                className="form-textarea w-full border border-gray-300 rounded-lg p-2.5 text-xs"
                placeholder="e.g. Expedited delivery for hospital/apartment complex."
                value={dispatchNotes}
                onChange={e => setDispatchNotes(e.target.value)}
              />
            </div>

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

