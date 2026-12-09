import { useState, useMemo, useEffect } from 'react';
import { Search, Filter, Plus, Eye, X, ShieldCheck, RefreshCw, Compass, Send } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import Modal from '../../components/common/Modal';
import Timeline from '../../components/common/Timeline';
import MapContainer from '../../components/common/MapContainer';
import { mockOrders, ORDER_STATUSES, ORDER_PRIORITIES } from '../../data/mockData';
import { useToast } from '../../context/ToastContext';
import { classifyOrderEmergency } from '../../utils/emergencyClassifier';
import orderApi from '../../services/orderApi';
import operatorApi from '../../services/operatorApi';
import { mapBackendOrder } from '../../utils/orderMapper';

export default function AdminOrders() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [orders, setOrders] = useState([]);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);
  const [routingOrder, setRoutingOrder] = useState(null);
  const [selectedOperatorId, setSelectedOperatorId] = useState('');
  const [autoRouting, setAutoRouting] = useState(false);
  const [adminPinnedCoords, setAdminPinnedCoords] = useState(null);
  const [adminResolvedPlace, setAdminResolvedPlace] = useState('');
  const [adminGeocoding, setAdminGeocoding] = useState(false);

  const [newOrderForm, setNewOrderForm] = useState({
    customerName: '',
    quantity: 10000,
    address: '',
    purpose: 'Residential Complex',
    priority: 'normal',
    date: '',
    time: '',
    notes: '',
  });
  const { success, error: showError, info } = useToast();

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const [res, opRes] = await Promise.allSettled([
        orderApi.getAll(),
        operatorApi.listOperators(),
      ]);

      if (res.status === 'fulfilled') {
        const rawList = res.value?.data?.orders || (Array.isArray(res.value?.data) ? res.value.data : []);
        setOrders(rawList.map(mapBackendOrder));
      } else {
        setOrders([]);
      }

      if (opRes.status === 'fulfilled' && opRes.value?.data) {
        setOperators(opRes.value.data);
      }
    } catch (err) {
      console.warn('[AdminOrders] Failed to load data from database:', err);
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  const handleAutoRoute = async () => {
    setAutoRouting(true);
    try {
      const res = await orderApi.autoDispatchAll();
      const dCount = res.data?.dispatched_count || 0;
      const qCount = res.data?.queued_count || 0;
      if (dCount > 0 || qCount > 0) {
        success(res.data?.message || `Auto-dispatched ${dCount} order(s) to regional hubs & available drivers!`);
      } else {
        info('All waiting orders are already routed and dispatched.');
      }
      fetchOrders();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Auto-dispatch failed');
    } finally {
      setAutoRouting(false);
    }
  };

  const handleAutoDispatchRow = async (row) => {
    try {
      const res = await orderApi.autoDispatchOrder(row.rawId || row.id);
      if (res.data?.dispatched) {
        success(res.data?.message || 'Order auto-confirmed & dispatched to available driver!');
      } else {
        info(res.data?.message || 'Confirmed in matched Regional Hub queue.');
      }
      fetchOrders();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Auto-dispatch failed');
    }
  };

  const handleConfirmRoute = async () => {
    if (!routingOrder || !selectedOperatorId) return;
    try {
      const res = await operatorApi.routeOrder(routingOrder.rawId || routingOrder.id, Number(selectedOperatorId));
      success(res.data.message || 'Order successfully routed to Operator hub!');
      setRoutingOrder(null);
      fetchOrders();
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Failed to route order');
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleAdminCreateOrder = async () => {
    const classification = classifyOrderEmergency({
      purpose: newOrderForm.purpose,
      address: newOrderForm.address,
      notes: newOrderForm.notes,
      requestedPriority: newOrderForm.priority,
    });

    let assignedId = `ORD-2026-${String(mockOrders.length + 1).padStart(3, '0')}`;
    let autoInfo = null;

    try {
      const payload = {
        quantity_litres: Number(newOrderForm.quantity) || 10000,
        address: newOrderForm.address || 'Bangalore',
        purpose: newOrderForm.purpose,
        priority: newOrderForm.priority,
        requested_datetime: new Date(`${newOrderForm.date || '2026-11-13'}T${newOrderForm.time || '10:00'}:00`).toISOString(),
        special_notes: newOrderForm.notes || '',
        ...(adminPinnedCoords ? { latitude: adminPinnedCoords.lat, longitude: adminPinnedCoords.lng } : {}),
      };
      const res = await orderApi.create(payload);
      if (res?.data?.id) {
        assignedId = `ORD-2026-${String(res.data.id).padStart(3, '0')}`;
        autoInfo = res.data.automation_info || null;
      }
    } catch (err) {
      console.warn('[AdminOrders] Failed to create in DB, fallback local:', err);
    }

    const newOrder = {
      id: assignedId,
      customerId: 99,
      customerName: newOrderForm.customerName || 'Admin Registered Client',
      quantity: Number(newOrderForm.quantity) || 10000,
      location: {
        lat: adminPinnedCoords?.lat ?? 12.9716,
        lng: adminPinnedCoords?.lng ?? 77.5946,
        address: newOrderForm.address || 'Bangalore',
      },
      purpose: newOrderForm.purpose,
      requestDate: new Date(`${newOrderForm.date || '2026-11-13'}T${newOrderForm.time || '10:00'}:00`).toISOString(),
      deliveryDate: null,
      priority: classification.priority,
      isEmergency: classification.isEmergency,
      emergencyReason: classification.reasonSummary,
      status: autoInfo?.order_status || 'pending',
      notes: newOrderForm.notes ? `${newOrderForm.notes}\n${classification.reasonSummary}` : classification.reasonSummary,
      tankerId: autoInfo?.tanker_vehicle || null,
      driverName: autoInfo?.driver_name || null,
      estimatedETA: autoInfo?.estimated_travel_min ? `${autoInfo.estimated_travel_min} min` : null,
    };

    mockOrders.unshift(newOrder);
    await fetchOrders();
    setShowCreate(false);
    if (autoInfo?.dispatched) {
      success(`Order created, auto-routed to ${autoInfo.zone} & dispatched to ${autoInfo.driver_name} (${autoInfo.tanker_vehicle})!`);
    } else {
      success(
        classification.isEmergency
          ? `Order created & auto-routed as EMERGENCY!`
          : 'Order created & automatically routed to its Regional Hub!'
      );
    }
  };

  const filteredOrders = useMemo(() => {
    let data = [...orders];
    if (search) {
      const s = search.toLowerCase();
      data = data.filter(o => o.id?.toLowerCase().includes(s) || o.customerName?.toLowerCase().includes(s) || o.location?.address?.toLowerCase().includes(s));
    }
    if (statusFilter) data = data.filter(o => o.status === statusFilter);
    if (priorityFilter) data = data.filter(o => o.priority === priorityFilter);
    return data;
  }, [orders, search, statusFilter, priorityFilter]);

  const columns = [
    { key: 'id', label: 'Order ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'quantity', label: 'Quantity', sortable: true, render: (v) => `${v?.toLocaleString()} L` },
    { key: 'location', label: 'Location', render: (_, row) => <span className="text-xs max-w-[180px] truncate block">{row.location?.address}</span> },
    {
      key: 'zone',
      label: 'Hub & Auto-Fleet',
      render: (_, row) => {
        const isWaiting = ['pending', 'confirmed'].includes(row.status);
        return (
          <div className="flex items-center gap-1.5 flex-wrap">
            {(row.zone || row.operatorName) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 text-purple-700 border border-purple-200">
                <Compass size={11} className="text-purple-600" />
                {row.zone || row.operatorName}
              </span>
            )}
            {row.driverName && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {row.driverName}
              </span>
            )}
            {isWaiting && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleAutoDispatchRow(row);
                }}
                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg cursor-pointer inline-flex items-center gap-1 transition-colors"
                title="Auto-match hub & assign available driver immediately"
              >
                <Send size={11} /> Auto-Dispatch
              </button>
            )}
          </div>
        );
      },
    },
    { key: 'purpose', label: 'Purpose', sortable: true },
    { key: 'requestDate', label: 'Date', sortable: true, render: (v) => v ? new Date(v).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—' },
    { key: 'priority', label: 'Priority', sortable: true, render: (v) => <PriorityBadge priority={v} /> },
    { key: 'isEmergency', label: '', render: (v) => v ? <span className="text-red-500 text-[10px] font-bold uppercase">⚠ Emergency</span> : null },
    { key: 'status', label: 'Status', sortable: true, render: (v) => <StatusBadge status={v} /> },
    {
      key: 'actions', label: '', render: (_, row) => (
        <button onClick={(e) => { e.stopPropagation(); setSelectedOrder(row); }} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-navy-600 cursor-pointer">
          <Eye size={16} />
        </button>
      ),
    },
  ];

  const deliveryTimeline = selectedOrder ? [
    { status: 'Order Placed', time: selectedOrder.requestDate, note: `Order placed by ${selectedOrder.customerName}` },
    ...(selectedOrder.status !== 'pending' && selectedOrder.status !== 'cancelled' ? [{ status: 'Allocated', time: selectedOrder.requestDate, note: `Tanker ${selectedOrder.tankerId || 'N/A'} assigned` }] : []),
    ...(selectedOrder.status === 'confirmed' || selectedOrder.status === 'in_transit' || selectedOrder.status === 'delivered' ? [{ status: 'Confirmed', time: selectedOrder.requestDate, note: 'Order confirmed by dispatch' }] : []),
    ...(selectedOrder.status === 'in_transit' || selectedOrder.status === 'delivered' ? [{ status: 'In Transit', time: selectedOrder.requestDate, note: `Driver ${selectedOrder.driverName || 'N/A'} en route` }] : []),
    ...(selectedOrder.status === 'delivered' ? [{ status: 'Delivered', time: selectedOrder.deliveryDate, note: 'Delivery completed' }] : []),
  ] : [];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Orders Management</h1>
          <p className="text-sm text-gray-500">{filteredOrders.length} orders retrieved from database</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleAutoRoute}
            disabled={autoRouting}
            className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
            title="Automatically match delivery locations to regional Bangalore operators"
          >
            <Compass size={14} className={autoRouting ? 'animate-spin' : ''} />
            {autoRouting ? 'Auto-Dispatching...' : 'Auto-Confirm & Dispatch All'}
          </button>
          <button
            type="button"
            onClick={fetchOrders}
            disabled={loading}
            className="btn btn-secondary flex items-center gap-1.5 cursor-pointer text-xs"
            title="Refresh orders from database"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
          <button onClick={() => setShowCreate(true)} className="btn btn-primary cursor-pointer text-xs">
            <Plus size={16} /> Create Order
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200">
            <Search size={16} className="text-gray-400" />
            <input type="text" placeholder="Search by ID, customer, location..." value={search} onChange={e => setSearch(e.target.value)} className="bg-transparent text-sm outline-none w-full" />
            {search && <button onClick={() => setSearch('')} className="cursor-pointer"><X size={14} className="text-gray-400" /></button>}
          </div>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="form-select w-auto min-w-[140px]">
            <option value="">All Statuses</option>
            {ORDER_STATUSES.map(s => <option key={s} value={s}>{s.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}</option>)}
          </select>
          <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="form-select w-auto min-w-[130px]">
            <option value="">All Priorities</option>
            {ORDER_PRIORITIES.map(p => <option key={p} value={p}>{p.charAt(0).toUpperCase() + p.slice(1)}</option>)}
          </select>
          {(statusFilter || priorityFilter || search) && (
            <button onClick={() => { setSearch(''); setStatusFilter(''); setPriorityFilter(''); }} className="btn btn-secondary btn-sm">
              <X size={14} /> Clear
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <DataTable columns={columns} data={filteredOrders} onRowClick={setSelectedOrder} pageSize={8} emptyMessage="No orders match your filters." />

      {/* Order Detail Modal */}
      <Modal isOpen={!!selectedOrder} onClose={() => setSelectedOrder(null)} title={`Order ${selectedOrder?.id}`} size="lg">
        {selectedOrder && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">Order Information</h4>
                <div className="space-y-2">
                  <InfoRow label="Customer" value={selectedOrder.customerName} />
                  <InfoRow label="Quantity" value={`${selectedOrder.quantity.toLocaleString()} Liters`} />
                  <InfoRow label="Purpose" value={selectedOrder.purpose} />
                  <InfoRow label="Location" value={selectedOrder.location.address} />
                  <InfoRow label="Requested" value={new Date(selectedOrder.requestDate).toLocaleString('en-IN')} />
                  <InfoRow label="Priority" value={<PriorityBadge priority={selectedOrder.priority} />} />
                  <InfoRow label="Status" value={<StatusBadge status={selectedOrder.status} />} />
                  <InfoRow
                    label="Emergency"
                    value={
                      selectedOrder.isEmergency ? (
                        <span className="text-red-600 font-bold text-xs bg-red-50 px-2 py-0.5 rounded border border-red-200">
                          🚨 Auto-Detected Emergency
                        </span>
                      ) : (
                        <span className="text-gray-500 text-xs">Standard</span>
                      )
                    }
                  />
                  {selectedOrder.emergencyReason && (
                    <div className="p-2 bg-amber-50 rounded text-[11px] text-amber-900 border border-amber-200">
                      <span className="font-semibold block mb-0.5">AI Classification:</span>
                      {selectedOrder.emergencyReason}
                    </div>
                  )}
                  {selectedOrder.notes && <InfoRow label="Notes" value={selectedOrder.notes} />}
                </div>
              </div>
              {selectedOrder.tankerId && (
                <div>
                  <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">Assignment</h4>
                  <div className="space-y-2">
                    <InfoRow label="Tanker" value={selectedOrder.tankerId} />
                    <InfoRow label="Driver" value={selectedOrder.driverName} />
                    {selectedOrder.estimatedETA && (
                      <InfoRow
                        label="ETA"
                        value={
                          Number.isNaN(new Date(selectedOrder.estimatedETA).getTime())
                            ? selectedOrder.estimatedETA
                            : new Date(selectedOrder.estimatedETA).toLocaleString('en-IN')
                        }
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">Delivery Timeline</h4>
              <Timeline items={deliveryTimeline} />
            </div>
            {selectedOrder.location?.lat && selectedOrder.location?.lng && (
              <div className="md:col-span-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-gray-500 uppercase">Pinned Delivery Location (OpenStreetMap)</h4>
                  <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                    {Number(selectedOrder.location.lat).toFixed(5)}, {Number(selectedOrder.location.lng).toFixed(5)}
                  </span>
                </div>
                <MapContainer
                  height="210px"
                  zoom={16}
                  markers={[{
                    id: `detail-${selectedOrder.id}`,
                    type: selectedOrder.isEmergency ? 'emergency' : 'customer',
                    lat: selectedOrder.location.lat,
                    lng: selectedOrder.location.lng,
                    label: selectedOrder.location.area || 'Delivery Pin',
                    title: `${selectedOrder.id} · ${selectedOrder.customerName}`,
                    subtitle: selectedOrder.location.address,
                    openPopup: true,
                  }]}
                />
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create Order Modal */}
      <Modal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create New Order"
        size="lg"
        footer={
          <>
            <button onClick={() => setShowCreate(false)} className="btn btn-secondary">Cancel</button>
            <button onClick={handleAdminCreateOrder} className="btn btn-primary">Create Order</button>
          </>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="form-label">Customer Name</label>
            <input
              type="text"
              className="form-input"
              value={newOrderForm.customerName}
              onChange={e => setNewOrderForm({ ...newOrderForm, customerName: e.target.value })}
              placeholder="Enter customer name"
            />
          </div>
          <div>
            <label className="form-label">Quantity (Liters)</label>
            <input
              type="number"
              className="form-input"
              value={newOrderForm.quantity}
              onChange={e => setNewOrderForm({ ...newOrderForm, quantity: e.target.value })}
              placeholder="e.g., 10000"
            />
          </div>
          <div className="md:col-span-2 space-y-2">
            <div className="flex items-center justify-between">
              <label className="form-label mb-0">Delivery Address &amp; Pin</label>
              <button
                type="button"
                disabled={adminGeocoding}
                onClick={async () => {
                  if (!newOrderForm.address.trim()) {
                    showError('Enter an address first');
                    return;
                  }
                  setAdminGeocoding(true);
                  try {
                    const res = await orderApi.geocode(newOrderForm.address.trim());
                    if (res?.data?.lat && res?.data?.lon) {
                      setAdminPinnedCoords({ lat: res.data.lat, lng: res.data.lon });
                      setAdminResolvedPlace(res.data.display_name || res.data.area);
                    }
                  } catch {
                    showError('Could not locate address; click directly on the map below.');
                  } finally {
                    setAdminGeocoding(false);
                  }
                }}
                className="text-[11px] font-semibold text-navy-700 hover:text-navy-900 underline cursor-pointer"
              >
                {adminGeocoding ? 'Locating...' : 'Pin Address on Map'}
              </button>
            </div>
            <input
              type="text"
              className="form-input"
              value={newOrderForm.address}
              onChange={e => setNewOrderForm({ ...newOrderForm, address: e.target.value })}
              placeholder="Enter full delivery address (e.g., VBHC Vaibhava, Chandapura, Bangalore)..."
            />
            {adminPinnedCoords && (
              <p className="text-[11px] font-mono text-emerald-700">
                {adminResolvedPlace ? `${adminResolvedPlace} · ` : ''}
                {adminPinnedCoords.lat.toFixed(5)}, {adminPinnedCoords.lng.toFixed(5)}
              </p>
            )}
            <MapContainer
              height="185px"
              center={[12.9716, 77.5946]}
              zoom={adminPinnedCoords ? 16 : 11}
              markers={adminPinnedCoords ? [{
                lat: adminPinnedCoords.lat,
                lng: adminPinnedCoords.lng,
                type: 'customer',
                label: adminResolvedPlace || 'Order Delivery Pin',
                draggable: true,
                openPopup: true,
                onDragEnd: ({ lat, lng }) => {
                  setAdminPinnedCoords({ lat, lng });
                  setAdminResolvedPlace('Adjusted Map Pin');
                },
              }] : []}
              onMapClick={({ lat, lng }) => {
                setAdminPinnedCoords({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
                setAdminResolvedPlace('Pinned Directly on Map');
              }}
            />
          </div>
          <div>
            <label className="form-label">Purpose</label>
            <select
              className="form-select"
              value={newOrderForm.purpose}
              onChange={e => setNewOrderForm({ ...newOrderForm, purpose: e.target.value })}
            >
              <option>Residential Complex</option>
              <option>Hospital</option>
              <option>Medical Clinic / Healthcare</option>
              <option>School</option>
              <option>Fire Station / Fire Service</option>
              <option>Construction Site</option>
              <option>Industrial Plant</option>
              <option>Other</option>
            </select>
          </div>
          <div>
            <label className="form-label">Requested Priority</label>
            <select
              className="form-select"
              value={newOrderForm.priority}
              onChange={e => setNewOrderForm({ ...newOrderForm, priority: e.target.value })}
            >
              <option value="normal">Normal</option>
              <option value="low">Low</option>
              <option value="high">High</option>
            </select>
          </div>
          <div>
            <label className="form-label">Preferred Delivery Date</label>
            <input
              type="date"
              className="form-input"
              value={newOrderForm.date}
              onChange={e => setNewOrderForm({ ...newOrderForm, date: e.target.value })}
            />
          </div>
          <div>
            <label className="form-label">Preferred Time</label>
            <input
              type="time"
              className="form-input"
              value={newOrderForm.time}
              onChange={e => setNewOrderForm({ ...newOrderForm, time: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <label className="form-label">Notes &amp; Situational Context</label>
            <textarea
              className="form-textarea"
              rows={2}
              value={newOrderForm.notes}
              onChange={e => setNewOrderForm({ ...newOrderForm, notes: e.target.value })}
              placeholder="Any special instructions or emergency indicators..."
            />
          </div>
          <div className="md:col-span-2 p-3 bg-blue-50/70 border border-blue-200/80 rounded-lg flex items-center gap-2 text-xs text-blue-900">
            <ShieldCheck size={16} className="text-blue-600 shrink-0" />
            <span>AI Emergency Engine evaluates facility type, scarcity zones, and situational notes automatically upon creation.</span>
          </div>
        </div>
      </Modal>

      {/* Route Order to Operator Hub Modal */}
      {routingOrder && (
        <Modal
          isOpen={true}
          onClose={() => setRoutingOrder(null)}
          title={`Route Order ${routingOrder.id} to Regional Operator`}
          size="md"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-purple-50 rounded-xl border border-purple-200 space-y-1">
              <div className="flex items-center justify-between font-bold text-purple-900">
                <span>{routingOrder.customerName}</span>
                <span className="text-blue-600">{routingOrder.quantity?.toLocaleString()} L</span>
              </div>
              <p className="text-gray-600">{routingOrder.location?.address}</p>
              {routingOrder.notes && <p className="text-gray-500 italic mt-1">Notes: {routingOrder.notes}</p>}
            </div>

            <div>
              <label className="form-label font-bold text-gray-900 mb-1 block">
                Select Bangalore Regional Operator Hub *
              </label>
              {operators.length === 0 ? (
                <div className="p-3 bg-amber-50 rounded-lg text-amber-800 border border-amber-200">
                  ⚠ No Operator accounts are registered in the system yet. Please register an Operator on the Sign Up page.
                </div>
              ) : (
                <select
                  className="form-select w-full border border-gray-300 rounded-lg p-2.5 text-xs bg-white font-medium text-gray-900"
                  value={selectedOperatorId}
                  onChange={e => setSelectedOperatorId(e.target.value)}
                >
                  <option value="">-- Choose Regional Operator --</option>
                  {operators.map(op => (
                    <option key={op.id} value={op.id}>
                      {op.zone} Hub — {op.name} ({op.active_drivers_count} drivers, {op.active_tankers_count} tankers)
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setRoutingOrder(null)}
                className="btn btn-secondary text-xs px-4 py-2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedOperatorId || operators.length === 0}
                onClick={handleConfirmRoute}
                className="btn btn-primary text-xs px-5 py-2 flex items-center gap-1.5 cursor-pointer bg-purple-600 hover:bg-purple-700"
              >
                <Compass size={14} /> Confirm Hub Routing
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div className="flex items-start justify-between text-sm">
      <span className="text-gray-500 text-xs">{label}</span>
      <span className="text-gray-800 text-xs text-right max-w-[200px]">{value}</span>
    </div>
  );
}
