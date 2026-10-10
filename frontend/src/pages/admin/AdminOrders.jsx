import { useState, useMemo } from 'react';
import { Search, Filter, Plus, Eye, X } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import Modal from '../../components/common/Modal';
import Timeline from '../../components/common/Timeline';
import { mockOrders, ORDER_STATUSES, ORDER_PRIORITIES } from '../../data/mockData';
import { useToast } from '../../context/ToastContext';

export default function AdminOrders() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const { success } = useToast();

  const filteredOrders = useMemo(() => {
    let data = [...mockOrders];
    if (search) {
      const s = search.toLowerCase();
      data = data.filter(o => o.id.toLowerCase().includes(s) || o.customerName.toLowerCase().includes(s) || o.location.address.toLowerCase().includes(s));
    }
    if (statusFilter) data = data.filter(o => o.status === statusFilter);
    if (priorityFilter) data = data.filter(o => o.priority === priorityFilter);
    return data;
  }, [search, statusFilter, priorityFilter]);

  const columns = [
    { key: 'id', label: 'Order ID', sortable: true, render: (v) => <span className="font-medium text-navy-700">{v}</span> },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'quantity', label: 'Quantity', sortable: true, render: (v) => `${v?.toLocaleString()} L` },
    { key: 'location', label: 'Location', render: (_, row) => <span className="text-xs max-w-[180px] truncate block">{row.location?.address}</span> },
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
          <p className="text-sm text-gray-500">{filteredOrders.length} orders found</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="btn btn-primary">
          <Plus size={16} /> Create Order
        </button>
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
                  {selectedOrder.isEmergency && <InfoRow label="Emergency" value={<span className="text-red-600 font-bold text-xs">⚠ YES</span>} />}
                  {selectedOrder.notes && <InfoRow label="Notes" value={selectedOrder.notes} />}
                </div>
              </div>
              {selectedOrder.tankerId && (
                <div>
                  <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">Assignment</h4>
                  <div className="space-y-2">
                    <InfoRow label="Tanker" value={selectedOrder.tankerId} />
                    <InfoRow label="Driver" value={selectedOrder.driverName} />
                    {selectedOrder.estimatedETA && <InfoRow label="ETA" value={new Date(selectedOrder.estimatedETA).toLocaleString('en-IN')} />}
                  </div>
                </div>
              )}
            </div>
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">Delivery Timeline</h4>
              <Timeline items={deliveryTimeline} />
            </div>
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
            <button onClick={() => { setShowCreate(false); success('Order created successfully!'); }} className="btn btn-primary">Create Order</button>
          </>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="form-label">Customer Name</label>
            <input type="text" className="form-input" placeholder="Enter customer name" />
          </div>
          <div>
            <label className="form-label">Quantity (Liters)</label>
            <input type="number" className="form-input" placeholder="e.g., 10000" />
          </div>
          <div className="md:col-span-2">
            <label className="form-label">Delivery Address</label>
            <input type="text" className="form-input" placeholder="Enter full delivery address" />
          </div>
          <div>
            <label className="form-label">Purpose</label>
            <select className="form-select">
              <option>Residential Complex</option>
              <option>Construction Site</option>
              <option>Hospital</option>
              <option>School</option>
              <option>Industrial Plant</option>
              <option>Other</option>
            </select>
          </div>
          <div>
            <label className="form-label">Priority</label>
            <select className="form-select">
              <option value="normal">Normal</option>
              <option value="low">Low</option>
              <option value="high">High</option>
              <option value="emergency">Emergency</option>
            </select>
          </div>
          <div>
            <label className="form-label">Preferred Delivery Date</label>
            <input type="date" className="form-input" />
          </div>
          <div>
            <label className="form-label">Preferred Time</label>
            <input type="time" className="form-input" />
          </div>
          <div className="md:col-span-2">
            <label className="form-label">Notes</label>
            <textarea className="form-textarea" rows={3} placeholder="Any special instructions..." />
          </div>
          <div className="md:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="rounded border-gray-300" />
              <span className="text-red-600 font-medium">Mark as Emergency Order</span>
            </label>
          </div>
        </div>
      </Modal>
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
