import { useState, useEffect } from 'react';
import { Eye, RefreshCw, Truck } from 'lucide-react';
import DataTable from '../../components/common/DataTable';
import StatusBadge from '../../components/common/StatusBadge';
import Modal from '../../components/common/Modal';
import Timeline from '../../components/common/Timeline';
import { useAuth } from '../../context/AuthContext';
import deliveryApi from '../../services/deliveryApi';

export default function DriverDeliveries() {
  const { user } = useAuth();
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  const fetchDeliveries = async () => {
    setLoading(true);
    try {
      const res = await deliveryApi.getAll();
      const raw = res?.data?.deliveries || (Array.isArray(res?.data) ? res.data : []);
      const mapped = raw.map(d => ({
        id: d.id,
        rawId: d.raw_id || d.id,
        orderId: d.order_id,
        customerName: d.customer_name || 'Customer',
        tankerId: d.tanker_id || 'Tanker',
        tankerVehicle: d.tanker_vehicle || '',
        quantity: d.quantity || d.actual_quantity_litres || 10000,
        distance: d.distance || 0,
        destination: d.destination || { address: 'Customer Location' },
        pickup: d.pickup || { address: 'Water Board Depot, Anna Salai' },
        status: d.status || d.delivery_status || 'scheduled',
        timeline: d.timeline || [
          { status: 'Assigned', time: d.start_time || new Date().toISOString(), note: 'Delivery allocated to driver' },
          ...(d.completion_time ? [{ status: 'Delivered', time: d.completion_time, note: 'Delivery completed' }] : []),
        ],
      }));
      setDeliveries(mapped);
    } catch (err) {
      console.warn('[DriverDeliveries] Error loading deliveries:', err);
      setDeliveries([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeliveries();
  }, [user]);

  const columns = [
    { key: 'id', label: 'Delivery ID', sortable: true, render: (v) => <span className="font-semibold text-navy-700">{v}</span> },
    { key: 'orderId', label: 'Order', render: (v) => <span className="font-medium text-navy-600">{v}</span> },
    { key: 'customerName', label: 'Customer', sortable: true },
    { key: 'tankerId', label: 'Tanker', render: (v, row) => <span>{v} {row.tankerVehicle && <span className="text-gray-400 text-xs">({row.tankerVehicle})</span>}</span> },
    { key: 'quantity', label: 'Quantity', render: (v) => `${v?.toLocaleString()} L` },
    { key: 'distance', label: 'Distance', render: (v) => `${v} km` },
    { key: 'destination', label: 'Destination', render: (_, row) => <span className="text-xs truncate max-w-[180px] block">{row.destination?.address}</span> },
    { key: 'status', label: 'Status', render: (v) => <StatusBadge status={v} /> },
    {
      key: 'actions',
      label: '',
      render: (_, row) => (
        <button
          onClick={(e) => {
            e.stopPropagation();
            setSelected(row);
          }}
          className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-navy-600 cursor-pointer"
        >
          <Eye size={16} />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Assigned Deliveries</h1>
          <p className="text-sm text-gray-500">{deliveries.length} delivery trip(s) assigned to your fleet account</p>
        </div>
        <button
          onClick={fetchDeliveries}
          disabled={loading}
          className="btn btn-secondary btn-sm self-start sm:self-auto flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <DataTable
        columns={columns}
        data={deliveries}
        onRowClick={setSelected}
        pageSize={8}
        emptyMessage={
          <div className="py-8 text-center text-gray-500">
            <Truck size={28} className="mx-auto text-gray-400 mb-2" />
            <p className="font-medium">No deliveries assigned yet</p>
            <p className="text-xs text-gray-400 mt-0.5">When orders are allocated to you by an admin, they will appear here.</p>
          </div>
        }
      />

      {/* Detail Modal */}
      <Modal isOpen={!!selected} onClose={() => setSelected(null)} title={`Delivery Details · ${selected?.id}`} size="md">
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-xl text-xs">
              <div>
                <span className="text-gray-400 block text-[11px]">Customer</span>
                <span className="font-semibold text-gray-800">{selected.customerName}</span>
              </div>
              <div>
                <span className="text-gray-400 block text-[11px]">Water Volume</span>
                <span className="font-semibold text-gray-800">{selected.quantity?.toLocaleString()} Litres</span>
              </div>
              <div>
                <span className="text-gray-400 block text-[11px]">Pickup</span>
                <span className="font-medium text-gray-700">{selected.pickup?.address}</span>
              </div>
              <div>
                <span className="text-gray-400 block text-[11px]">Destination</span>
                <span className="font-medium text-gray-700">{selected.destination?.address}</span>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Delivery Progress</h4>
              <Timeline steps={selected.timeline || []} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
