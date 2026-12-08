import { useState, useEffect, useCallback } from 'react';
import {
  Download, RefreshCw, Droplets, Truck, AlertTriangle, CheckCircle2, Users, Building2
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell
} from 'recharts';
import analyticsApi from '../../services/analyticsApi';
import { useToast } from '../../context/ToastContext';
import LoadingState from '../../components/common/LoadingState';
import ErrorState from '../../components/common/ErrorState';

export default function AdminAnalytics() {
  const [dateRange, setDateRange] = useState('6months');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const { success, error: showError } = useToast();

  const fetchAnalytics = useCallback(async (rangeParam = dateRange) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await analyticsApi.getOverview({ date_range: rangeParam });
      setData(res.data);
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Failed to load analytics data';
      setErrorMsg(msg);
      showError(msg);
    } finally {
      setLoading(false);
    }
  }, [dateRange, showError]);

  useEffect(() => {
    let active = true;
    analyticsApi
      .getOverview({ date_range: dateRange })
      .then((res) => {
        if (active) {
          setData(res.data);
          setErrorMsg(null);
        }
      })
      .catch((err) => {
        if (active) {
          setErrorMsg(err.response?.data?.detail || err.message || 'Failed to load analytics data');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dateRange]);

  const handleExportCsv = () => {
    if (!data) return;
    const lines = ['Section,Name,Metric 1,Metric 2,Metric 3'];
    (data.demand_by_area || []).forEach((r) => {
      lines.push(`Live Area Demand,"${r.area}",${r.orders} orders,${r.litres} L,${r.emergency_orders} emergency`);
    });
    (data.tanker_utilization || []).forEach((t) => {
      lines.push(`Tanker Utilization,"${t.vehicle}",${t.trips} trips,${t.utilization_pct}%,${t.allocated_litres} L`);
    });
    (data.historical_zone_demand || []).forEach((z) => {
      lines.push(`1-Year Historical Zone,"${z.area}",${z.avg_daily_litres} avg L/day,${z.peak_daily_litres} peak L/day,${z.total_litres} total L`);
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `water-tanker-analytics-${dateRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    success('Analytics report exported as CSV.');
  };

  if (loading && !data) {
    return <LoadingState message="Loading live operational & regional analytics..." fullPage />;
  }

  if (errorMsg && !data) {
    return <ErrorState message={errorMsg} onRetry={() => fetchAnalytics(dateRange)} />;
  }

  const summary = data?.summary || {};
  const orderTrends = data?.order_trends || [];
  const demandByArea = data?.demand_by_area || [];
  const demandByPurpose = data?.demand_by_purpose || [];
  const tankerUtil = data?.tanker_utilization || [];
  const driverPerf = data?.driver_performance || [];
  const emergency = data?.emergency || {};
  const histZones = data?.historical_zone_demand || [];
  const statusPie = (data?.status_breakdown || []).filter((s) => s.value > 0);
  const deliveryPerf = data?.delivery_performance || {};

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] p-6 text-white shadow-lg shadow-slate-900/10 border border-slate-800/80">
        <div className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-[11px] font-semibold text-blue-200 mb-1.5">
              Live Operational Intelligence
            </span>
            <h1 className="text-2xl font-extrabold text-white">Analytics &amp; Operational Reports</h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
              Real-time metrics from MySQL orders, fleet allocations, and 1-year historical zone records
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={dateRange}
              onChange={(e) => {
                setLoading(true);
                setDateRange(e.target.value);
              }}
              className="rounded-xl px-3 py-1.5 text-xs font-semibold bg-white/10 text-white border border-white/15 focus:outline-none [&>option]:text-slate-900"
              aria-label="Date range"
            >
              <option value="7days">Last 7 Days</option>
              <option value="30days">Last 30 Days</option>
              <option value="6months">Last 6 Months</option>
              <option value="1year">Last 1 Year</option>
              <option value="all">All Time</option>
            </select>
            <button
              type="button"
              onClick={() => fetchAnalytics(dateRange)}
              disabled={loading}
              className="btn btn-sm bg-white/10 hover:bg-white/15 text-white border border-white/15 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="btn btn-sm btn-primary border-0 cursor-pointer"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiBox
          icon={<Droplets size={18} className="text-blue-600" />}
          label="Water Requested"
          value={`${((summary.total_requested_litres || 0) / 1000).toFixed(1)}K L`}
          sub={`${summary.total_orders || 0} orders (${summary.pending_orders || 0} pending, ${summary.allocated_orders || 0} active)`}
        />
        <KpiBox
          icon={<CheckCircle2 size={18} className="text-emerald-600" />}
          label="Delivery Completion"
          value={`${summary.delivery_completion_rate_pct ?? 0}%`}
          sub={`${deliveryPerf.completed || 0}/${deliveryPerf.total || 0} completed · Avg ETA ${summary.avg_travel_min || 0} min`}
        />
        <KpiBox
          icon={<AlertTriangle size={18} className="text-red-600" />}
          label="Emergency Orders"
          value={`${summary.emergency_orders || 0} (${summary.emergency_rate_pct ?? 0}%)`}
          sub={`${emergency.pending || 0} active · ${emergency.resolved || 0} resolved`}
        />
        <KpiBox
          icon={<Truck size={18} className="text-navy-700" />}
          label="Fleet Capacity"
          value={`${tankerUtil.reduce((acc, t) => acc + (t.capacity || 0), 0).toLocaleString()} L`}
          sub={`${summary.active_tankers || 0} tankers · ${driverPerf.length} drivers`}
        />
      </div>

      {/* Order Trends & Live MySQL Area Demand */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">MySQL Order Trends</h3>
            <p className="text-xs text-gray-500">Orders by status over selected window</p>
          </div>
          <div className="card-body">
            {orderTrends.length === 0 ? (
              <EmptyChartState message="No orders recorded in this date range yet." />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={orderTrends} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="orders" fill="#102a43" name="Total Orders" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="delivered" fill="#16a34a" name="Delivered" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="pending" fill="#2563eb" name="Pending / Active" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="cancelled" fill="#dc2626" name="Cancelled" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">Live Area-Wise Demand (MySQL Orders)</h3>
            <p className="text-xs text-gray-500">Actual water litres ordered by customer delivery area</p>
          </div>
          <div className="card-body">
            {demandByArea.length === 0 ? (
              <EmptyChartState message="No area demand records found for this date range." />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={demandByArea} layout="vertical" barSize={18}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`} />
                  <YAxis type="category" dataKey="area" tick={{ fontSize: 10 }} width={120} />
                  <Tooltip
                    formatter={(v, _name, item) => [
                      `${Number(v).toLocaleString()} L (${item?.payload?.orders || 0} orders)`,
                      'Requested Volume',
                    ]}
                  />
                  <Bar dataKey="litres" fill="#2563eb" radius={[0, 4, 4, 0]} name="Ordered Litres" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Tanker Utilization + Order Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">Tanker Fleet Utilization &amp; Trips</h3>
            <p className="text-xs text-gray-500">Real load utilization % and assigned trips from MySQL allocations</p>
          </div>
          <div className="card-body">
            {tankerUtil.length === 0 ? (
              <EmptyChartState message="No tankers configured in fleet." />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={tankerUtil}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="vehicle" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="utilization_pct" fill="#102a43" name="Capacity Load %" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="trips" fill="#0d9488" name="Assigned Trips" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">Order Status &amp; Emergency Distribution</h3>
            <p className="text-xs text-gray-500">Live operational split across active &amp; completed orders</p>
          </div>
          <div className="card-body flex flex-col sm:flex-row items-center gap-4">
            {statusPie.length === 0 ? (
              <EmptyChartState message="No order distribution data in this window." />
            ) : (
              <>
                <ResponsiveContainer width="55%" height={220}>
                  <PieChart>
                    <Pie
                      data={statusPie}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={78}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {statusPie.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => `${v} order(s)`} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex-1 w-full space-y-2.5">
                  {statusPie.map((item) => (
                    <div key={item.name} className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                      <span className="text-xs text-gray-600 flex-1">{item.name}</span>
                      <span className="text-sm font-bold text-gray-900">{item.value}</span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-gray-100 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-gray-400">Standard Orders</p>
                      <p className="font-bold text-gray-900">{emergency.standard || 0}</p>
                    </div>
                    <div>
                      <p className="text-gray-400">Avg Route ETA</p>
                      <p className="font-bold text-gray-900">{deliveryPerf.avg_travel_min || 0} min</p>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Historical 1-Year Regional Zone Demand + Purpose & Driver Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card lg:col-span-2">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">
              1-Year Historical Regional Consumption Benchmark (Avg vs Peak Daily Demand)
            </h3>
            <p className="text-xs text-gray-500">
              Computed from {histZones[0]?.days_observed || 340}+ cleaned daily water-demand records per zone
            </p>
          </div>
          <div className="card-body">
            {histZones.length === 0 ? (
              <EmptyChartState message="Historical zone benchmark unavailable." />
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={histZones}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="area" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={55} />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`} />
                  <Tooltip formatter={(v) => `${Number(v).toLocaleString()} L/day`} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="avg_daily_litres" fill="#334e68" name="Avg Daily Demand (L)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="peak_daily_litres" fill="#d97706" name="Peak Day Demand (L)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card">
            <div className="card-header">
              <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                <Building2 size={15} className="text-navy-600" /> Demand by Facility Purpose
              </h3>
            </div>
            <div className="divide-y divide-gray-100">
              {demandByPurpose.length === 0 ? (
                <p className="p-4 text-xs text-gray-400 text-center">No facility orders in selected range.</p>
              ) : (
                demandByPurpose.map((p) => (
                  <div key={p.purpose} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-gray-800">{p.purpose}</p>
                      <p className="text-[11px] text-gray-400">{p.orders} order(s)</p>
                    </div>
                    <span className="font-mono font-bold text-navy-800">{p.litres.toLocaleString()} L</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                <Users size={15} className="text-navy-600" /> Driver Performance
              </h3>
            </div>
            <div className="divide-y divide-gray-100">
              {driverPerf.length === 0 ? (
                <p className="p-4 text-xs text-gray-400 text-center">No drivers found.</p>
              ) : (
                driverPerf.slice(0, 6).map((d) => (
                  <div key={d.driver} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-gray-800">{d.driver}</p>
                      <p className="text-[11px] text-gray-400">
                        {d.zone} · {d.successful}/{d.period} completed
                      </p>
                    </div>
                    <span className="font-semibold text-amber-600">★ {d.rating.toFixed(1)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiBox({ icon, label, value, sub }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">{label}</span>
        {icon}
      </div>
      <p className="text-lg font-bold text-gray-900 mt-1">{value}</p>
      {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function EmptyChartState({ message }) {
  return (
    <div className="h-[240px] flex items-center justify-center text-xs text-gray-400 text-center px-4">
      {message}
    </div>
  );
}
