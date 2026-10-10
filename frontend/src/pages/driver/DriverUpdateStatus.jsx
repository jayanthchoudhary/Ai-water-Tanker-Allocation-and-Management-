import { useState } from 'react';
import { CheckCircle, Loader2 } from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { mockDeliveries, mockDrivers, DELIVERY_STATUSES } from '../../data/mockData';

const STATUS_FLOW = ['assigned', 'picked_up', 'in_transit', 'arrived', 'delivered'];

export default function DriverUpdateStatus() {
  const { user } = useAuth();
  const { success } = useToast();
  const driver = mockDrivers.find(d => d.id === user?.id) || mockDrivers[0];
  const activeDelivery = mockDeliveries.filter(d => d.driverId === driver.id).find(d => d.status !== 'delivered');
  const [currentStatus, setCurrentStatus] = useState(activeDelivery?.status || 'assigned');
  const [updating, setUpdating] = useState(false);
  const [note, setNote] = useState('');

  if (!activeDelivery) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-gray-900">Update Delivery Status</h1>
        <EmptyState title="No active delivery" message="You don't have an active delivery to update." />
      </div>
    );
  }

  const currentIdx = STATUS_FLOW.indexOf(currentStatus);
  const nextStatus = currentIdx < STATUS_FLOW.length - 1 ? STATUS_FLOW[currentIdx + 1] : null;

  const handleUpdate = () => {
    if (!nextStatus) return;
    setUpdating(true);
    setTimeout(() => {
      setCurrentStatus(nextStatus);
      setNote('');
      setUpdating(false);
      success(`Status updated to "${nextStatus.replace(/_/g, ' ')}"`);
    }, 1000);
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Update Delivery Status</h1>
        <p className="text-sm text-gray-500">{activeDelivery.id} · {activeDelivery.customerName}</p>
      </div>

      {/* Delivery Info */}
      <div className="card p-4 space-y-2">
        <div className="flex items-center justify-between text-sm"><span className="text-gray-500">Order</span><span className="font-medium">{activeDelivery.orderId}</span></div>
        <div className="flex items-center justify-between text-sm"><span className="text-gray-500">Quantity</span><span className="font-medium">{activeDelivery.quantity.toLocaleString()} L</span></div>
        <div className="flex items-center justify-between text-sm"><span className="text-gray-500">Destination</span><span className="font-medium text-xs text-right max-w-[250px]">{activeDelivery.destination.address}</span></div>
      </div>

      {/* Status Progress */}
      <div className="card p-6">
        <h3 className="text-sm font-semibold text-gray-800 mb-4">Delivery Progress</h3>
        <div className="flex items-center justify-between mb-6">
          {STATUS_FLOW.map((status, idx) => {
            const isCompleted = idx <= currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <div key={status} className="flex flex-col items-center flex-1">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                  isCompleted ? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-500'
                } ${isCurrent ? 'ring-2 ring-green-300 ring-offset-2' : ''}`}>
                  {isCompleted ? <CheckCircle size={16} /> : idx + 1}
                </div>
                <p className={`text-[10px] mt-1.5 capitalize text-center ${isCompleted ? 'text-green-700 font-medium' : 'text-gray-400'}`}>
                  {status.replace(/_/g, ' ')}
                </p>
                {idx < STATUS_FLOW.length - 1 && (
                  <div className={`absolute h-0.5 w-full ${isCompleted ? 'bg-green-500' : 'bg-gray-200'}`} style={{ display: 'none' }} />
                )}
              </div>
            );
          })}
        </div>

        {/* Current Status */}
        <div className="p-4 bg-gray-50 rounded-lg mb-4">
          <p className="text-xs text-gray-500">Current Status</p>
          <div className="mt-1"><StatusBadge status={currentStatus} /></div>
        </div>

        {/* Update Form */}
        {nextStatus ? (
          <div className="space-y-3">
            <div>
              <label className="form-label">Note (optional)</label>
              <textarea className="form-textarea" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={`Add a note for "${nextStatus.replace(/_/g, ' ')}" status...`} />
            </div>
            <button onClick={handleUpdate} disabled={updating} className="btn btn-primary w-full py-2.5">
              {updating ? <><Loader2 size={16} className="animate-spin" /> Updating...</> : <>Update to: <span className="capitalize font-bold">{nextStatus.replace(/_/g, ' ')}</span></>}
            </button>
          </div>
        ) : (
          <div className="p-4 bg-green-50 rounded-lg text-center border border-green-200">
            <CheckCircle size={24} className="text-green-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-green-700">Delivery Completed!</p>
            <p className="text-xs text-green-600 mt-1">This delivery has been marked as delivered.</p>
          </div>
        )}
      </div>
    </div>
  );
}
