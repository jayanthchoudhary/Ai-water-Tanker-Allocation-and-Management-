import { useState, useEffect } from 'react';
import { CheckCircle, Loader2, Truck, RefreshCw } from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import driverApi from '../../services/driverApi';
import deliveryApi from '../../services/deliveryApi';

const STATUS_FLOW = ['scheduled', 'en_route_pickup', 'at_pickup', 'en_route_delivery', 'arrived', 'completed'];

const STATUS_LABELS = {
  scheduled: 'Scheduled (Awaiting Start)',
  en_route_pickup: 'En Route to Depot Pickup',
  at_pickup: 'At Depot (Loading Water)',
  en_route_delivery: 'In Transit (En Route to Customer)',
  arrived: 'Arrived at Customer Location',
  completed: 'Delivered & Completed',
};

export default function DriverUpdateStatus() {
  const { user } = useAuth();
  const { success, error: showError } = useToast();
  const [activeDelivery, setActiveDelivery] = useState(null);
  const [currentStatus, setCurrentStatus] = useState('scheduled');
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [note, setNote] = useState('');

  const fetchActive = async () => {
    setLoading(true);
    try {
      const res = await driverApi.getMe();
      if (res?.data?.active_delivery) {
        setActiveDelivery(res.data.active_delivery);
        setCurrentStatus(res.data.active_delivery.status || 'scheduled');
      } else {
        setActiveDelivery(null);
      }
    } catch (err) {
      console.warn('[DriverUpdateStatus] Error fetching active delivery:', err);
      setActiveDelivery(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchActive();
  }, [user]);

  if (loading) {
    return (
      <div className="space-y-4 max-w-2xl mx-auto">
        <h1 className="text-xl font-bold text-gray-900">Update Delivery Status</h1>
        <div className="card p-8 text-center text-gray-400 text-sm">Loading dispatch status...</div>
      </div>
    );
  }

  if (!activeDelivery) {
    return (
      <div className="space-y-4 max-w-2xl mx-auto">
        <h1 className="text-xl font-bold text-gray-900">Update Delivery Status</h1>
        <EmptyState
          title="No Active Delivery Assignment"
          message="You do not have any active delivery assigned to update right now."
          icon={Truck}
        />
      </div>
    );
  }

  const currentIdx = STATUS_FLOW.indexOf(currentStatus);
  const nextStatus = currentIdx >= 0 && currentIdx < STATUS_FLOW.length - 1 ? STATUS_FLOW[currentIdx + 1] : null;

  const handleUpdate = async () => {
    if (!nextStatus) return;
    setUpdating(true);
    try {
      const rawId = activeDelivery.raw_id || activeDelivery.id;
      await deliveryApi.updateStatus(rawId, nextStatus, note);
      setCurrentStatus(nextStatus);
      setNote('');
      success(`Delivery status updated to "${STATUS_LABELS[nextStatus] || nextStatus}"!`);

      if (nextStatus === 'completed') {
        success('Delivery marked as COMPLETED! Order marked delivered and your tanker is now free.');
        setActiveDelivery(null);
      } else {
        await fetchActive();
      }
    } catch (err) {
      console.error('[DriverStatus] Update failed:', err);
      showError(err.response?.data?.detail || err.message || 'Failed to update delivery status in database');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Update Delivery Status</h1>
          <p className="text-sm text-gray-500">
            {activeDelivery.id} · {activeDelivery.customer_name}
          </p>
        </div>
        <button
          onClick={fetchActive}
          className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-500 cursor-pointer"
          title="Refresh"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {/* Delivery Summary Info */}
      <div className="card p-4 space-y-2.5">
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-500 text-xs">Order Number</span>
          <span className="font-semibold text-navy-800">{activeDelivery.order_id}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-500 text-xs">Water Volume</span>
          <span className="font-semibold text-gray-800">{(activeDelivery.quantity || 10000).toLocaleString()} Litres</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-500 text-xs">Assigned Tanker</span>
          <span className="font-mono text-xs text-navy-700">{activeDelivery.tanker_id} ({activeDelivery.tanker_vehicle})</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-500 text-xs">Destination Address</span>
          <span className="text-xs text-gray-700 font-medium max-w-[280px] text-right truncate">
            {activeDelivery.destination?.address || 'Customer Location'}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm pt-2 border-t border-gray-100">
          <span className="text-gray-500 text-xs">Current Dispatch Status</span>
          <StatusBadge status={currentStatus} />
        </div>
      </div>

      {/* Status Transition Card */}
      <div className="card p-5 space-y-4">
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Advance Delivery Stage</h3>

        <div className="p-3 bg-navy-50 rounded-xl border border-navy-100 text-xs text-navy-900 flex items-center justify-between">
          <div>
            <span className="text-gray-500 block text-[11px]">Current Stage</span>
            <span className="font-semibold capitalize">{STATUS_LABELS[currentStatus] || currentStatus}</span>
          </div>
          {nextStatus && (
            <div className="text-right">
              <span className="text-gray-500 block text-[11px]">Next Stage</span>
              <span className="font-bold text-navy-800 capitalize">{STATUS_LABELS[nextStatus] || nextStatus}</span>
            </div>
          )}
        </div>

        {nextStatus ? (
          <div className="space-y-3">
            <div>
              <label className="form-label text-xs">Driver Log Note (Optional)</label>
              <input
                type="text"
                className="form-input text-xs"
                placeholder="e.g. Tanker filled at depot, departing to customer"
                value={note}
                onChange={e => setNote(e.target.value)}
              />
            </div>

            <button
              onClick={handleUpdate}
              disabled={updating}
              className="btn btn-primary w-full py-2.5 flex items-center justify-center gap-2 cursor-pointer font-semibold"
            >
              {updating ? (
                <><Loader2 size={16} className="animate-spin" /> Updating Status in Database...</>
              ) : (
                <><CheckCircle size={16} /> Confirm: Move to {STATUS_LABELS[nextStatus] || nextStatus}</>
              )}
            </button>
          </div>
        ) : (
          <div className="p-4 bg-green-50 border border-green-200 rounded-xl text-center">
            <CheckCircle size={24} className="mx-auto text-green-600 mb-1" />
            <p className="text-xs font-bold text-green-900">Delivery Completed</p>
            <p className="text-[11px] text-green-700 mt-0.5">This delivery is fully delivered. Your tanker is ready for new allocations.</p>
          </div>
        )}
      </div>
    </div>
  );
}
