import { useState, useEffect } from 'react';
import { Zap, CheckCircle, AlertCircle, Loader2, RefreshCw, AlertTriangle, Truck, User } from 'lucide-react';
import StatusBadge from '../../components/common/StatusBadge';
import PriorityBadge from '../../components/common/PriorityBadge';
import { useToast } from '../../context/ToastContext';
import allocationApi from '../../services/allocationApi';
import orderApi from '../../services/orderApi';
import tankerApi from '../../services/tankerApi';
import driverApi from '../../services/driverApi';
import { mapBackendOrder } from '../../utils/orderMapper';

export default function AdminAllocations() {
  const [pendingOrders, setPendingOrders] = useState([]);
  const [availableTankers, setAvailableTankers] = useState([]);
  const [availableDrivers, setAvailableDrivers] = useState([]);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const { success, error: showError, info } = useToast();

  // Load real database data for orders, tankers, and drivers
  const fetchResources = async () => {
    setLoading(true);
    try {
      const [ordersRes, tankersRes, driversRes] = await Promise.allSettled([
        orderApi.getAll({ status: 'pending' }),
        tankerApi.getAll({ status: 'available' }),
        driverApi.getAll({ status: 'available' }),
      ]);

      // 1. Process pending orders from database
      if (ordersRes.status === 'fulfilled' && ordersRes.value?.data) {
        const raw = ordersRes.value.data.orders || (Array.isArray(ordersRes.value.data) ? ordersRes.value.data : []);
        const mapped = raw
          .filter(o => o.status === 'pending')
          .map(mapBackendOrder);
        setPendingOrders(mapped);
      } else {
        setPendingOrders([]);
      }

      // 2. Process available tankers from database
      if (tankersRes.status === 'fulfilled' && tankersRes.value?.data) {
        const rawT = tankersRes.value.data.tankers || (Array.isArray(tankersRes.value.data) ? tankersRes.value.data : []);
        const availT = rawT.filter(t => t.status === 'available').map(t => ({
          id: `TK-${String(t.id).padStart(3, '0')}`,
          rawId: t.id,
          vehicleNumber: t.vehicle_number || t.vehicleNumber,
          capacity: t.capacity_litres || t.capacity || 10000,
          status: t.status,
          driverName: t.driver_name || null,
        }));
        setAvailableTankers(availT);
      } else {
        setAvailableTankers([]);
      }

      // 3. Process available drivers from database
      if (driversRes.status === 'fulfilled' && driversRes.value?.data) {
        const rawD = driversRes.value.data.drivers || (Array.isArray(driversRes.value.data) ? driversRes.value.data : []);
        const availD = rawD.filter(d => (d.availability_status || d.status) === 'available').map(d => ({
          id: `DRV-${String(d.id).padStart(3, '0')}`,
          rawId: d.id,
          name: d.name || `Driver #${d.id}`,
          license: d.license_number || d.license,
          status: d.availability_status || d.status || 'available',
        }));
        setAvailableDrivers(availD);
      } else {
        setAvailableDrivers([]);
      }
    } catch (err) {
      console.error('[AdminAllocations] Failed to load resources:', err);
      showError('Failed to load fleet resources from database');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResources();
  }, []);

  // Run the backend AI allocation engine
  const runAllocation = async () => {
    if (pendingOrders.length === 0) {
      info('No pending orders to allocate.');
      return;
    }

    setRunning(true);
    try {
      const res = await allocationApi.runAllocation();
      if (res?.data?.allocations) {
        const rawAlloc = res.data.allocations;
        const mapped = rawAlloc.map(a => {
          const isAllocated = a.status === 'allocated';
          return {
            allocationId: a.allocation_id,
            orderId: a.order_code || `ORD-2026-${String(a.order_id).padStart(3, '0')}`,
            orderPriority: a.order_priority || 'normal',
            orderQuantity: a.order_quantity || 10000,
            customerName: a.customer_name || 'Customer',
            tankerId: a.tanker_code || (a.tanker_id ? `TK-${String(a.tanker_id).padStart(3, '0')}` : 'N/A'),
            tankerVehicle: a.tanker_vehicle || '',
            tankerCapacity: a.tanker_capacity || 0,
            driverName: a.driver_name || 'Unassigned',
            distance: a.distance_km || 0,
            estimatedTime: a.estimated_travel_min || 0,
            status: isAllocated ? 'recommended' : a.status,
            reason: a.reason || null,
            factors: a.factors || {
              priorityScore: 80,
              distanceScore: 85,
              capacityMatch: 100,
              availability: 100,
            },
          };
        });

        setResults(mapped);
        const allocatedCount = res.data.summary?.allocated || mapped.filter(r => r.status === 'recommended').length;
        if (allocatedCount > 0) {
          success(`AI Allocation Complete! ${allocatedCount} order(s) successfully allocated & stored in database.`);
        } else {
          showError(res.data.allocations[0]?.reason || 'Could not allocate orders due to resource constraints.');
        }

        // Refresh fleet & orders state
        await fetchResources();
      }
    } catch (err) {
      console.error('[AdminAllocations] Allocation error:', err);
      showError(err.response?.data?.detail || err.message || 'AI Allocation failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleApprove = async (r) => {
    try {
      if (r.allocationId) {
        await allocationApi.approve(r.allocationId);
      }
      success(`Allocation for ${r.orderId} approved and scheduled for dispatch!`);
      // Update local result status
      setResults(prev => prev.map(item => item.orderId === r.orderId ? { ...item, status: 'active' } : item));
    } catch (err) {
      showError('Failed to approve allocation');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Intelligent Allocation</h1>
          <p className="text-sm text-gray-500">Live AI tanker-to-order matching engine based on priority, distance &amp; volume</p>
        </div>
        <button
          onClick={fetchResources}
          disabled={loading}
          className="btn btn-secondary btn-sm self-start sm:self-auto flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh Data
        </button>
      </div>

      {/* Resource Summary Cards from Real Database */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. Pending Orders */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Pending Orders</h3>
            <span className={`text-lg font-bold ${pendingOrders.length > 0 ? 'text-amber-600' : 'text-gray-400'}`}>
              {pendingOrders.length}
            </span>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {pendingOrders.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">No pending orders awaiting allocation</p>
            ) : (
              pendingOrders.map(o => (
                <div key={o.id} className="flex items-center justify-between text-xs p-2.5 bg-gray-50 rounded-lg border border-gray-100">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-navy-800">{o.id}</span>
                      {o.isEmergency && (
                        <span className="bg-red-100 text-red-700 text-[10px] font-bold px-1.5 py-0.2 rounded">
                          EMERGENCY
                        </span>
                      )}
                    </div>
                    <p className="text-gray-500 text-[11px] mt-0.5">{o.customerName} · {o.quantity.toLocaleString()} L</p>
                  </div>
                  <PriorityBadge priority={o.priority} />
                </div>
              ))
            )}
          </div>
        </div>

        {/* 2. Available Tankers */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Available Tankers</h3>
            <span className={`text-lg font-bold ${availableTankers.length > 0 ? 'text-green-600' : 'text-gray-400'}`}>
              {availableTankers.length}
            </span>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {availableTankers.length === 0 ? (
              <p className="text-xs text-gray-400 py-4 text-center">No available tankers in fleet</p>
            ) : (
              availableTankers.map(t => (
                <div key={t.id} className="flex items-center justify-between text-xs p-2.5 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="flex items-center gap-2">
                    <Truck size={14} className="text-navy-600" />
                    <div>
                      <span className="font-semibold text-navy-800">{t.id}</span>
                      <span className="text-gray-400 font-mono ml-2">({t.vehicleNumber})</span>
                      <p className="text-gray-500 text-[11px]">{(t.capacity / 1000).toFixed(0)}K Litres capacity</p>
                    </div>
                  </div>
                  <StatusBadge status={t.status} size="sm" />
                </div>
              ))
            )}
          </div>
        </div>

        {/* 3. Available Drivers */}
        <div className="card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-800">Available Drivers</h3>
            <span className={`text-lg font-bold ${availableDrivers.length > 0 ? 'text-blue-600' : 'text-gray-400'}`}>
              {availableDrivers.length}
            </span>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {availableDrivers.length === 0 ? (
              <div className="text-center py-4">
                <p className="text-xs text-gray-400">No active drivers in fleet</p>
                <p className="text-[10px] text-navy-500 mt-1">Drivers registering via Create Account will appear here</p>
              </div>
            ) : (
              availableDrivers.map(d => (
                <div key={d.id} className="flex items-center justify-between text-xs p-2.5 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="flex items-center gap-2">
                    <User size={14} className="text-emerald-600" />
                    <div>
                      <span className="font-semibold text-gray-800">{d.name}</span>
                      <p className="text-gray-400 font-mono text-[10px]">{d.license}</p>
                    </div>
                  </div>
                  <StatusBadge status={d.status} size="sm" />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Run Intelligent Allocation Button */}
      <div className="flex flex-col items-center justify-center p-4 bg-gradient-to-r from-navy-50 via-blue-50/40 to-navy-50 rounded-2xl border border-navy-100/60">
        <button
          onClick={runAllocation}
          disabled={running || pendingOrders.length === 0}
          className="btn btn-primary btn-lg px-8 shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {running ? (
            <><Loader2 size={18} className="animate-spin" /> Running AI Optimization Engine...</>
          ) : (
            <><Zap size={18} /> Run Intelligent Allocation</>
          )}
        </button>
        <p className="text-xs text-gray-500 mt-2 text-center">
          {pendingOrders.length === 0
            ? 'No pending orders to allocate. Create an order as customer to test.'
            : `Ready to match ${pendingOrders.length} pending order(s) against available tankers and drivers.`}
        </p>
      </div>

      {/* Allocation Results */}
      {results && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-800">Allocation Results</h2>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1 text-green-600 font-semibold">
                <CheckCircle size={14} /> {results.filter(r => r.status === 'recommended' || r.status === 'allocated' || r.status === 'active').length} Allocated
              </span>
              <span className="flex items-center gap-1 text-red-600 font-semibold">
                <AlertCircle size={14} /> {results.filter(r => r.status !== 'recommended' && r.status !== 'allocated' && r.status !== 'active').length} Unmatched
              </span>
            </div>
          </div>

          <div className="table-container">
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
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
                {results.map((r, idx) => {
                  const isSuccess = r.status === 'recommended' || r.status === 'allocated' || r.status === 'active';
                  return (
                    <tr key={idx}>
                      <td className="font-semibold text-navy-800">{r.orderId}</td>
                      <td className="text-gray-700">{r.customerName}</td>
                      <td><PriorityBadge priority={r.orderPriority} /></td>
                      <td className="text-gray-700 font-medium">{r.orderQuantity.toLocaleString()} L</td>
                      <td className="font-mono">{r.tankerId}</td>
                      <td>{r.tankerCapacity > 0 ? `${(r.tankerCapacity / 1000).toFixed(0)}K L` : '—'}</td>
                      <td>{r.driverName}</td>
                      <td>{isSuccess ? `${r.distance} km` : '—'}</td>
                      <td>{isSuccess ? `${r.estimatedTime} min` : '—'}</td>
                      <td>
                        {isSuccess ? (
                          <StatusBadge status={r.status} />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 text-xs font-semibold bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                            <AlertTriangle size={12} /> {r.reason || 'Unmatched'}
                          </span>
                        )}
                      </td>
                      <td>
                        {isSuccess && r.status !== 'active' && (
                          <button
                            onClick={() => handleApprove(r)}
                            className="btn btn-primary btn-sm cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Allocation Multi-Factor AI Breakdown */}
          {results.some(r => r.status === 'recommended' || r.status === 'allocated' || r.status === 'active') && (
            <div className="card">
              <div className="card-header">
                <h3 className="text-sm font-semibold text-gray-800">Multi-Factor Allocation Scores</h3>
              </div>
              <div className="card-body">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                  {results.filter(r => r.factors).slice(0, 3).map((r, idx) => (
                    <div key={idx} className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                      <p className="text-xs font-bold text-navy-800 mb-2">{r.orderId} · {r.customerName}</p>
                      <Factor label="Priority Score" value={r.factors.priorityScore} />
                      <Factor label="Distance Match" value={r.factors.distanceScore} />
                      <Factor label="Capacity Match" value={r.factors.capacityMatch} />
                      <Factor label="Availability" value={r.factors.availability} />
                    </div>
                  ))}
                  <div className="p-3 bg-navy-50/70 rounded-xl border border-navy-100 flex flex-col items-center justify-center text-center">
                    <Zap size={22} className="text-navy-600 mb-2" />
                    <p className="text-xs font-semibold text-navy-900">AI Allocation Weighting</p>
                    <p className="text-[11px] text-navy-600 mt-1">40% Priority + 40% Distance + 20% Volume Match</p>
                  </div>
                </div>
              </div>
            </div>
          )}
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
          <div
            className={`h-full rounded-full ${value >= 80 ? 'bg-green-500' : value >= 60 ? 'bg-amber-500' : 'bg-red-400'}`}
            style={{ width: `${value}%` }}
          />
        </div>
        <span className="font-semibold text-gray-700 w-6 text-right">{value}</span>
      </div>
    </div>
  );
}
