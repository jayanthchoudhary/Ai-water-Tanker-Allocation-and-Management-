import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Brain, Loader2, TrendingUp, TrendingDown, Minus, RefreshCw,
  Award, Database, CheckCircle2, BarChart3, Sparkles, ArrowUpRight, ArrowDownRight, Calendar
} from 'lucide-react';
import {
  LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { useToast } from '../../context/ToastContext';
import predictionApi from '../../services/predictionApi';
import LoadingState from '../../components/common/LoadingState';
import ErrorState from '../../components/common/ErrorState';

export default function AdminPredictions() {
  const [selectedZone, setSelectedZone] = useState('ALL');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [retraining, setRetraining] = useState(false);
  const [overviewData, setOverviewData] = useState(null);
  const hasDataRef = useRef(false);
  const { success, error: showError } = useToast();

  const fetchOverview = useCallback(async (zoneParam = selectedZone, monthParam = selectedMonth) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await predictionApi.getOverview({
        zone: zoneParam === 'ALL' ? undefined : zoneParam,
        horizon_days: 30,
        month: monthParam || undefined,
      });
      setOverviewData(res.data);
      hasDataRef.current = true;
    } catch (err) {
      console.error('[AdminPredictions] Failed to load predictions:', err);
      const msg = err.response?.data?.detail || err.message || 'Failed to load ML demand predictions';
      setErrorMsg(msg);
      if (hasDataRef.current) {
        showError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedZone, selectedMonth, showError]);

  useEffect(() => {
    fetchOverview(selectedZone, selectedMonth);
  }, [selectedZone, selectedMonth, fetchOverview]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await predictionApi.generatePrediction({
        horizon_days: 30,
        retrain: false,
      });
      success(res.data?.message || 'Generated next-month forecast and saved to MySQL.');
      await fetchOverview(selectedZone, selectedMonth);
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Failed to generate predictions');
    } finally {
      setGenerating(false);
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      const res = await predictionApi.retrainModels(false);
      success(`Models retrained! Selected best model: ${res.data?.selected_model}`);
      await fetchOverview(selectedZone, selectedMonth);
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Model retraining failed');
    } finally {
      setRetraining(false);
    }
  };

  if (loading && !overviewData) {
    return <LoadingState message="Loading monthly demand forecast analysis..." fullPage />;
  }

  if (errorMsg && !overviewData) {
    return <ErrorState message={errorMsg} onRetry={() => fetchOverview(selectedZone, selectedMonth)} />;
  }

  const modelInfo = overviewData?.model_info || {};
  const series = overviewData?.series || {};
  const mysqlOrdersDemand = overviewData?.mysql_orders_demand || [];
  const storedCount = overviewData?.stored_db_predictions ?? 0;

  const modelComparison = modelInfo.model_comparison || [];
  const baseline = modelInfo.baseline_7d_rolling_mean;
  const featureImportance = modelInfo.feature_importance || [];
  const dataSource = modelInfo.data_source || {};
  const cleaning = modelInfo.cleaning_report || {};
  const zones = series.zones || dataSource.zones || [];

  const monthlyData = series.monthly || [];
  const areaWise = series.area_wise || [];
  const nextMonthSummary = series.next_month_summary || {};
  const selectableMonths = series.selectable_months || {};
  const forecastMonths = selectableMonths.forecast_months || [];
  const historicalMonths = selectableMonths.historical_months || [];

  const activeMonthKey = selectedMonth || series.selected_month || series.next_month || '';
  const activeMonthLabel = nextMonthSummary.month_label || series.selected_month_label || 'Next Month';
  const nextMonthLabel = series.next_month_label || nextMonthSummary.next_month_label || activeMonthLabel;
  const isNextMonth = Boolean(nextMonthSummary.is_next_month);
  const isForecastMonth = nextMonthSummary.is_forecast !== false;
  const daysInSelectedMonth = nextMonthSummary.days_in_month || 30;

  const highestArea = nextMonthSummary.highest_area || areaWise[0];
  const lowestArea = nextMonthSummary.lowest_area || (areaWise.length > 0 ? areaWise[areaWise.length - 1] : null);
  const highDemandAreas = nextMonthSummary.high_demand_areas || [];
  const lowDemandAreas = nextMonthSummary.low_demand_areas || [];
  const totalNextMonthL = nextMonthSummary.total_predicted_L ?? areaWise.reduce((acc, a) => acc + (a.next_month_demand_L || 0), 0);

  const barColorForPriority = (priority) => {
    if (priority === 'high') return '#dc2626';
    if (priority === 'low') return '#0d9488';
    return '#2563eb';
  };

  const formatMillionLitres = (litres) => {
    if (litres === null || litres === undefined) return '—';
    return `${(Number(litres) / 1_000_000).toFixed(2)} ML`;
  };

  const trendIcons = {
    increasing: <TrendingUp size={14} className="text-green-600" />,
    decreasing: <TrendingDown size={14} className="text-red-500" />,
    stable: <Minus size={14} className="text-gray-500" />,
  };
  const trendColors = {
    increasing: 'text-green-600',
    decreasing: 'text-red-500',
    stable: 'text-gray-600',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">
            Monthly Water Demand Analysis · {activeMonthLabel}
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {isNextMonth
              ? `Next month is ${nextMonthLabel} — analyze which areas will have high or low demand`
              : `Inspecting ${isForecastMonth ? 'projected' : 'historical actual'} high & low water demand areas for ${activeMonthLabel}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 bg-white border border-gray-200 rounded-lg px-2 py-0.5">
            <Calendar size={13} className="text-navy-600 shrink-0" />
            <select
              value={activeMonthKey}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="form-select border-0 py-1 pl-0 pr-6 text-xs font-semibold text-navy-900 focus:ring-0"
              aria-label="Select month"
            >
              {forecastMonths.length > 0 && (
                <optgroup label="Upcoming Forecast Months">
                  {forecastMonths.map((m) => (
                    <option key={m.month} value={m.month}>
                      {m.is_next_month ? `${m.label} (Next Month Forecast)` : `${m.label} (Forecast)`}
                    </option>
                  ))}
                </optgroup>
              )}
              {historicalMonths.length > 0 && (
                <optgroup label="Historical Actual Months">
                  {historicalMonths.map((m) => (
                    <option key={m.month} value={m.month}>
                      {m.label} (Actual)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <select
            value={selectedZone}
            onChange={(e) => setSelectedZone(e.target.value)}
            className="form-select w-auto text-xs"
            aria-label="Filter by zone"
          >
            <option value="ALL">All Zones (Aggregate)</option>
            {zones.map((z) => (
              <option key={z} value={z}>{z}</option>
            ))}
          </select>

          <button
            onClick={handleGenerate}
            disabled={generating || retraining}
            className="btn btn-primary btn-sm cursor-pointer"
          >
            {generating ? <><Loader2 size={14} className="animate-spin" /> Generating...</> : <><Brain size={14} /> Save {nextMonthLabel} Forecast</>}
          </button>
        </div>
      </div>

      {/* Clear Monthly Insight Banner */}
      {highestArea && lowestArea && (
        <div className="relative overflow-hidden px-5 py-4 rounded-2xl bg-gradient-to-r from-[#0B1120] via-[#131C31] to-[#1E293B] text-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-md shadow-slate-900/10 border border-slate-800/80">
          <div className="pointer-events-none absolute -right-8 -top-8 w-36 h-36 rounded-full bg-blue-500/15 blur-2xl" />
          <p className="relative text-xs sm:text-sm leading-relaxed">
            <span className="font-bold text-blue-300">
              {isNextMonth ? `Next Month (${activeMonthLabel})` : activeMonthLabel}:
            </span>{' '}
            {isForecastMonth ? 'Projected demand is' : 'Recorded actual demand was'}{' '}
            <strong className="font-mono text-white">{formatMillionLitres(totalNextMonthL)}</strong> ({daysInSelectedMonth} days) —{' '}
            Highest in <strong className="text-rose-200">{highestArea.area}</strong> ({formatMillionLitres(highestArea.next_month_demand_L)}) and
            Lowest in <strong className="text-emerald-200">{lowestArea.area}</strong> ({formatMillionLitres(lowestArea.next_month_demand_L)}).
          </p>
          <span className="relative text-[11px] font-bold px-3 py-1 rounded-full bg-white/10 text-blue-200 border border-white/15 shrink-0 self-start sm:self-auto">
            {isForecastMonth ? 'ML Monthly Forecast' : 'Historical Actual'}
          </span>
        </div>
      )}

      {/* TOP SECTION 1: Selected Month High vs Low Demand Callout Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-4 border-l-4 border-l-red-500 bg-red-50/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-red-700">
              Highest Demand Area · {activeMonthLabel}
            </span>
            <ArrowUpRight size={18} className="text-red-600" />
          </div>
          <p className="text-lg font-bold text-gray-900 mt-1">{highestArea?.area || '—'}</p>
          <p className="text-sm font-mono font-semibold text-red-700 mt-0.5">
            {highestArea ? `${highestArea.next_month_demand_L.toLocaleString()} L (${formatMillionLitres(highestArea.next_month_demand_L)})` : '—'}
          </p>
          {highDemandAreas.length > 0 && (
            <p className="text-[11px] text-gray-600 mt-2">
              <strong>High Demand Zones:</strong> {highDemandAreas.join(', ')}
            </p>
          )}
        </div>

        <div className="card p-4 border-l-4 border-l-teal-500 bg-teal-50/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-teal-700">
              Lowest Demand Area · {activeMonthLabel}
            </span>
            <ArrowDownRight size={18} className="text-teal-600" />
          </div>
          <p className="text-lg font-bold text-gray-900 mt-1">{lowestArea?.area || '—'}</p>
          <p className="text-sm font-mono font-semibold text-teal-700 mt-0.5">
            {lowestArea ? `${lowestArea.next_month_demand_L.toLocaleString()} L (${formatMillionLitres(lowestArea.next_month_demand_L)})` : '—'}
          </p>
          {lowDemandAreas.length > 0 && (
            <p className="text-[11px] text-gray-600 mt-2">
              <strong>Low Demand Zones:</strong> {lowDemandAreas.join(', ')}
            </p>
          )}
        </div>

        <div className="card p-4 border-l-4 border-l-navy-600">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-navy-700">
              Total {activeMonthLabel} Volume
            </span>
            <BarChart3 size={18} className="text-navy-600" />
          </div>
          <p className="text-lg font-bold text-gray-900 mt-1">{formatMillionLitres(totalNextMonthL)}</p>
          <p className="text-sm font-mono text-gray-700 mt-0.5">
            {totalNextMonthL.toLocaleString()} L across {areaWise.length} zones
          </p>
          <p className="text-[11px] text-gray-500 mt-2">
            {daysInSelectedMonth}-day {isForecastMonth ? 'ML forecast' : 'actual total'} · {storedCount.toLocaleString()} DB records synced
          </p>
        </div>
      </div>

      {/* TOP SECTION 2: Graphical Monthly Line Trend & High-vs-Low Area Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">
              Monthly Water Demand Trend (Actual vs {isNextMonth ? nextMonthLabel : `${nextMonthLabel} & ${activeMonthLabel}`})
            </h3>
            <p className="text-xs text-gray-500">
              {selectedZone === 'ALL' ? 'All 11 zones combined' : selectedZone} · Historical months + {nextMonthLabel} next-month forecast
            </p>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={50} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1_000_000).toFixed(1)}M`} />
                <Tooltip
                  formatter={(v) => (v !== null && v !== undefined ? `${Number(v).toLocaleString()} L (${formatMillionLitres(v)})` : 'Forecast Only')}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line
                  type="monotone"
                  dataKey="actual"
                  stroke="#102a43"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  name="Actual Monthly Demand (L)"
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="predicted"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  strokeDasharray="5 5"
                  dot={{ r: 4 }}
                  name="Predicted / Next Month (L)"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-gray-800">{activeMonthLabel} Demand by Area (High vs Low)</h3>
              <p className="text-xs text-gray-500">Ranked highest to lowest demand for {activeMonthLabel}</p>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-semibold">
              <span className="inline-flex items-center gap-1 text-red-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" /> High
              </span>
              <span className="inline-flex items-center gap-1 text-blue-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> Moderate
              </span>
              <span className="inline-flex items-center gap-1 text-teal-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-teal-600 inline-block" /> Low
              </span>
            </div>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={areaWise} layout="vertical" barSize={18}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1_000_000).toFixed(1)}M`} />
                <YAxis type="category" dataKey="area" tick={{ fontSize: 10 }} width={125} />
                <Tooltip formatter={(v) => `${Number(v).toLocaleString()} L (${formatMillionLitres(v)})`} />
                <Bar dataKey="next_month_demand_L" radius={[0, 4, 4, 0]} name="Next Month Demand (L)">
                  {areaWise.map((entry) => (
                    <Cell key={entry.area} fill={barColorForPriority(entry.priority)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* MIDDLE SECTION: Area-Wise Monthly Ranking Table + Live MySQL Order Demand */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="card lg:col-span-2">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">{activeMonthLabel} Area Demand Ranking (High vs Low)</h3>
            <p className="text-xs text-gray-500">Monthly volume, daily average, and change compared to the prior month</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Area / Zone</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">{activeMonthLabel} Demand</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Avg / Day</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">vs Prior Month</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Demand Level</th>
                </tr>
              </thead>
              <tbody>
                {areaWise.map((area, idx) => (
                  <tr key={area.area || idx} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-800">{area.area}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-gray-900">
                      {area.next_month_demand_L.toLocaleString()} L
                      <span className="block text-[10px] text-gray-400">{formatMillionLitres(area.next_month_demand_L)}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-gray-600">{area.avg_daily_L.toLocaleString()} L</td>
                    <td className="px-4 py-3">
                      <div className={`flex items-center gap-1.5 ${trendColors[area.trend]}`}>
                        {trendIcons[area.trend]}
                        <span className="text-xs font-medium capitalize">
                          {(area.pct_vs_prior_month >= 0 ? '+' : '')}{area.pct_vs_prior_month}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`badge ${
                          area.priority === 'high'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : area.priority === 'low'
                              ? 'bg-teal-50 text-teal-700 border border-teal-200'
                              : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}
                      >
                        {area.priority === 'high' ? 'High Demand' : area.priority === 'low' ? 'Low Demand' : 'Moderate'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card h-fit">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
              <Database size={15} className="text-navy-600" /> Live MySQL Order Demand
            </h3>
            <p className="text-[11px] text-gray-500">Actual customer requests currently in MySQL `orders`</p>
          </div>
          <div className="divide-y divide-gray-100">
            {mysqlOrdersDemand.length === 0 ? (
              <p className="p-4 text-xs text-gray-400 text-center">No active orders in MySQL yet.</p>
            ) : (
              mysqlOrdersDemand.map((row) => (
                <div key={row.area} className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-gray-800">{row.area}</p>
                    <p className="text-[11px] text-gray-400">{row.orders} order(s)</p>
                  </div>
                  <span className="font-mono font-bold text-navy-700">{row.requested_litres.toLocaleString()} L</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* BOTTOM SECTION: Model Accuracy (%), Comparison & Technical Provenance */}
      <div className="pt-2 border-t border-gray-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
              <Award size={16} className="text-emerald-600" />
              Forecasting Model Accuracy &amp; Evaluation Metrics
            </h2>
            <p className="text-xs text-gray-500">
              Active model: <strong>{modelInfo.selected_model || '—'}</strong> (v{modelInfo.model_version || '1.0'}) · Trained on {cleaning.date_start} to {cleaning.date_end}
            </p>
          </div>
          <button
            onClick={handleRetrain}
            disabled={retraining || generating}
            className="btn btn-secondary btn-sm cursor-pointer self-start sm:self-auto"
            title="Re-run Linear Regression, Random Forest, and XGBoost training & selection"
          >
            {retraining ? <><Loader2 size={14} className="animate-spin" /> Retraining...</> : <><RefreshCw size={14} /> Retrain Models</>}
          </button>
        </div>

        <div className="card">
          <div className="card-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-gray-800">
                Model Accuracy Comparison (Held-Out Chronological Test Set)
              </h3>
              <p className="text-xs text-gray-500">
                Evaluated on {cleaning.test_date_range?.[0]} to {cleaning.test_date_range?.[1]} · Selection criterion: {modelInfo.selection_criterion}
              </p>
            </div>
            {baseline && (
              <span className="text-xs text-gray-500 bg-gray-50 border border-gray-200 px-2.5 py-1 rounded-lg">
                7-Day Mean Baseline: Accuracy {(baseline.r2 * 100).toFixed(2)}% · RMSE {baseline.rmse?.toLocaleString()} L
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase">Model</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Accuracy (R² %)</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Test MAE (L)</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">Test RMSE (L)</th>
                  <th className="px-4 py-2.5 text-right text-xs font-semibold text-gray-500 uppercase">5-Fold TS CV RMSE</th>
                  <th className="px-4 py-2.5 text-center text-xs font-semibold text-gray-500 uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {modelComparison.map((m) => (
                  <tr key={m.model_key} className={`border-b border-gray-100 ${m.selected ? 'bg-emerald-50/40' : 'hover:bg-gray-50'}`}>
                    <td className="px-4 py-3 font-semibold text-gray-900">{m.model_name}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-bold text-emerald-700">
                      {m.r2 !== undefined && m.r2 !== null ? `${(m.r2 * 100).toFixed(2)}%` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">{m.mae?.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-navy-800">{m.rmse?.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-gray-600">{m.cv_rmse_mean?.toLocaleString()}</td>
                    <td className="px-4 py-3 text-center">
                      {m.selected ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 size={12} /> Active Model
                        </span>
                      ) : (
                        <span className="text-xs text-gray-400">Evaluated</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3 h-fit">
            <SummaryStat
              label="Data Source"
              value={dataSource.source_type === 'external_soweki_zenodo' ? 'SOWEKI (Zenodo)' : 'MySQL Orders'}
              sub={dataSource.doi ? `DOI: ${dataSource.doi}` : 'Internal DB'}
            />
            <SummaryStat
              label="Raw Records"
              value={(cleaning.raw_interval_rows || cleaning.raw_order_rows || 0).toLocaleString()}
              sub={`${cleaning.zones_count || zones.length} zones · ${dataSource.raw_unit || '15-min'}`}
            />
            <SummaryStat
              label="Cleaned Daily Rows"
              value={(cleaning.clean_zone_days || 0).toLocaleString()}
              sub={`Removed ${(cleaning.dropped_duplicate_rows || 0) + (cleaning.dropped_incomplete_days || 0) + (cleaning.dropped_documented_anomaly_days || 0) + (cleaning.dropped_zero_or_dropout_days || 0)} bad rows`}
            />
            <SummaryStat
              label="Chronological Split"
              value={modelInfo.split_date || '—'}
              sub={`${cleaning.train_rows || 0} train / ${cleaning.test_rows || 0} test`}
            />
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                <Sparkles size={15} className="text-navy-600" /> Top Model Drivers
              </h3>
            </div>
            <div className="card-body space-y-2">
              {featureImportance.slice(0, 5).map((f) => (
                <div key={f.feature} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono text-gray-700">{f.feature}</span>
                    <span className="font-semibold text-navy-800">{(f.importance * 100).toFixed(1)}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-navy-700 rounded-full"
                      style={{ width: `${Math.min(100, Math.max(4, f.importance * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
          <p className="text-xs text-blue-800">
            <strong>Model Provenance:</strong> Monthly projections and high/low zone rankings are computed by the saved{' '}
            <strong>{modelInfo.selected_model}</strong> model trained on real 15-minute water-demand sensor records from{' '}
            {dataSource.dataset_name || 'SOWEKI'} ({dataSource.date_start_utc} to {dataSource.date_end_utc}), split
            chronologically at {modelInfo.split_date}. No fabricated historical data or mock predictions are used.
          </p>
        </div>
      </div>
    </div>
  );
}

function SummaryStat({ label, value, sub }) {
  return (
    <div className="card p-3.5">
      <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">{label}</p>
      <p className="text-sm font-bold text-gray-900 mt-1 truncate" title={String(value)}>{value}</p>
      {sub && <p className="text-[11px] text-gray-500 mt-0.5 truncate" title={sub}>{sub}</p>}
    </div>
  );
}
