import { useState } from 'react';
import { Zap, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import { mockOrders, mockTankers, mockDrivers } from '../../data/mockData';
import { useToast } from '../../context/ToastContext';

export default function AdminAllocations() {
  const [results, setResults] = useState(null);
  const [running, setRunning] = useState(false);
  const { success, info } = useToast();

  const pendingOrders = mockOrders.filter(o => o.status === 'pending');
  const availableTankers = mockTankers.filter(t => t.status === 'available');
  const availableDrivers = mockDrivers.filter(d => d.status === 'on_duty');

  const runAllocation = () => {
    setRunning(true);
    setTimeout(() => {
      const allocationResults = pendingOrders.map((order, idx) => {
        const tanker = availableTankers[idx % availableTankers.length];
        const driver = availableDrivers[idx % availableDrivers.length];
        return {
          orderId: order.id,
          orderPriority: order.priority,
          orderQuantity: order.quantity,
          customerName: order.customerName,
          tankerId: tanker?.id || 'N/A',
          tankerCapacity: tanker?.capacity || 0,
          driverName: driver?.name || 'Unassigned',
          distance: (Math.random() * 25 + 2).toFixed(1),
          estimatedTime: Math.floor(Math.random() * 50 + 15),
          status: tanker && driver ? 'recommended' : 'insufficient_resources',
          factors: {
            priorityScore: order.priority === 'emergency' ? 100 : order.priority === 'high' ? 80 : order.priority === 'normal' ? 60 : 40,
            distanceScore: Math.floor(Math.random() * 30 + 70),
            capacityMatch: tanker ? Math.min(100, Math.round((order.quantity / tanker.capacity) * 100)) : 0,
            availability: tanker && driver ? 100 : 50,
          },
        };
      });
      setResults(allocationResults);
      setRunning(false);
      success(`Allocation complete! ${allocationResults.filter(r => r.status === 'recommended').length} orders matched.`);
    }, 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Intelligent Allocation</h1>
          <p className="text-sm text-gray-500">AI-powered tanker-order matching engine</p>
        </div>
      </div>

      {/* Resource Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Pending Orders</h3>
            <span className="text-lg font-bold text-amber-600">{pendingOrders.length}</span>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {pendingOrders.map(o => (
              <div key={o.id} className="flex items-center justify-between text-xs p-2 bg-gray-50 rounded-lg">
                <div>
                  <span className="font-medium text-navy-700">{o.id}</span>
                  <span className="text-gray-400 ml-2">{o.quantity.toLocaleString()} L</span>
                </div>
                <PriorityBadge priority={o.priority} />
              </div>
            ))}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Available Tankers</h3>
            <span className="text-lg font-bold text-green-600">{availableTankers.length}</span>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {availableTankers.map(t => (
              <div key={t.id} className="flex items-center justify-between text-xs p-2 bg-gray-50 rounded-lg">
                <div>
                  <span className="font-medium text-navy-700">{t.id}</span>
                  <span className="text-gray-400 ml-2">{(t.capacity / 1000).toFixed(0)}K L</span>
                </div>
                <StatusBadge status={t.status} size="sm" />
              </div>
            ))}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Available Drivers</h3>
            <span className="text-lg font-bold text-blue-600">{availableDrivers.length}</span>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {availableDrivers.map(d => (
              <div key={d.id} className="flex items-center justify-between text-xs p-2 bg-gray-50 rounded-lg">
                <span className="font-medium text-gray-700">{d.name}</span>
                <StatusBadge status={d.status} size="sm" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Run Button */}
      <div className="flex justify-center">
        <button onClick={runAllocation} disabled={running || pendingOrders.length === 0} className="btn btn-primary btn-lg px-8 shadow-md">
          {running ? <><Loader2 size={18} className="animate-spin" /> Running AI Allocation...</> : <><Zap size={18} /> Run Intelligent Allocation</>}
        </button>
      </div>

      {/* Results */}
      {results && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-800">Allocation Results</h2>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1 text-green-600"><CheckCircle size={14} /> {results.filter(r => r.status === 'recommended').length} Matched</span>
              <span className="flex items-center gap-1 text-red-600"><AlertCircle size={14} /> {results.filter(r => r.status !== 'recommended').length} Unmatched</span>
            </div>
          </div>

          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Priority</th>
                  <th>Quantity</th>
                  <th>Assigned Tanker</th>
                  <th>Capacity</th>
                  <th>Driver</th>
                  <th>Distance</th>
                  <th>ETA</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, idx) => (
                  <tr key={idx}>
                    <td className="font-medium text-navy-700">{r.orderId}</td>
                    <td><PriorityBadge priority={r.orderPriority} /></td>
                    <td>{r.orderQuantity.toLocaleString()} L</td>
                    <td className="font-mono">{r.tankerId}</td>
                    <td>{r.tankerCapacity > 0 ? `${(r.tankerCapacity / 1000).toFixed(0)}K L` : '—'}</td>
                    <td>{r.driverName}</td>
                    <td>{r.distance} km</td>
                    <td>{r.estimatedTime} min</td>
                    <td><StatusBadge status={r.status} /></td>
                    <td>
                      {r.status === 'recommended' && (
                        <button onClick={() => { info(`Allocation for ${r.orderId} approved`); }} className="btn btn-primary btn-sm">Approve</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Allocation Factors */}
          <div className="card">
            <div className="card-header">
              <h3 className="text-sm font-semibold text-gray-800">Allocation Factors</h3>
            </div>
            <div className="card-body">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {results.filter(r => r.status === 'recommended').slice(0, 3).map((r, idx) => (
                  <div key={idx} className="p-3 bg-gray-50 rounded-lg">
                    <p className="text-xs font-semibold text-navy-700 mb-2">{r.orderId}</p>
                    <Factor label="Priority Score" value={r.factors.priorityScore} />
                    <Factor label="Distance Match" value={r.factors.distanceScore} />
                    <Factor label="Capacity Match" value={r.factors.capacityMatch} />
                    <Factor label="Availability" value={r.factors.availability} />
                  </div>
                ))}
                <div className="p-3 bg-navy-50 rounded-lg flex flex-col items-center justify-center text-center">
                  <Zap size={20} className="text-navy-500 mb-2" />
                  <p className="text-xs font-medium text-navy-700">AI factors include priority, distance, capacity and resource availability</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Factor({ label, value }) {
  return (
    <div className="flex items-center justify-between text-xs mb-1.5">
      <span className="text-gray-500">{label}</span>
      <div className="flex items-center gap-1.5">
        <div className="w-12 h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div className={`h-full rounded-full ${value >= 80 ? 'bg-green-500' : value >= 60 ? 'bg-amber-500' : 'bg-red-400'}`} style={{ width: `${value}%` }} />
        </div>
        <span className="font-medium text-gray-700 w-6 text-right">{value}</span>
      </div>
    </div>
  );
}
