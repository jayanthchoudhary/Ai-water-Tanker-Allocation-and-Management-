import { useState } from 'react';
import { Brain, Loader2, TrendingUp, TrendingDown, Minus, RefreshCw } from 'lucide-react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { mockPredictions } from '../../data/mockData';
import { useToast } from '../../context/ToastContext';

export default function AdminPredictions() {
  const [tab, setTab] = useState('daily');
  const [generating, setGenerating] = useState(false);
  const { success } = useToast();

  const handleGenerate = () => {
    setGenerating(true);
    setTimeout(() => {
      setGenerating(false);
      success('Prediction model updated with latest data');
    }, 2500);
  };

  const trendIcons = { increasing: <TrendingUp size={14} className="text-green-600" />, decreasing: <TrendingDown size={14} className="text-red-500" />, stable: <Minus size={14} className="text-gray-500" /> };
  const trendColors = { increasing: 'text-green-600', decreasing: 'text-red-500', stable: 'text-gray-600' };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">AI Demand Prediction</h1>
          <p className="text-sm text-gray-500">Machine learning-based water demand forecasting</p>
        </div>
        <button onClick={handleGenerate} disabled={generating} className="btn btn-primary">
          {generating ? <><Loader2 size={16} className="animate-spin" /> Generating...</> : <><Brain size={16} /> Generate Prediction</>}
        </button>
      </div>

      {/* Tab selector */}
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
        {['daily', 'weekly'].map(t => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-1.5 text-sm font-medium rounded-md transition-all cursor-pointer capitalize ${tab === t ? 'bg-white shadow text-navy-800' : 'text-gray-500 hover:text-gray-700'}`}>{t}</button>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">Historical vs Predicted Demand ({tab === 'daily' ? 'Daily' : 'Weekly'})</h3>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={tab === 'daily' ? mockPredictions.daily : mockPredictions.weekly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey={tab === 'daily' ? 'date' : 'week'} tick={{ fontSize: 11 }} tickFormatter={tab === 'daily' ? (v) => new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : undefined} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`} />
                <Tooltip formatter={(v) => v ? `${v?.toLocaleString()} L` : 'N/A'} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="actual" stroke="#102a43" strokeWidth={2} dot={{ r: 3 }} name="Actual Demand" connectNulls={false} />
                <Line type="monotone" dataKey="predicted" stroke="#2563eb" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 3 }} name="Predicted Demand" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="text-sm font-semibold text-gray-800">Area-wise Demand Prediction</h3>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={mockPredictions.areaWise} layout="vertical" barSize={16}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`} />
                <YAxis type="category" dataKey="area" tick={{ fontSize: 10 }} width={140} />
                <Tooltip formatter={(v) => `${v?.toLocaleString()} L`} />
                <Bar dataKey="demand" fill="#334e68" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Prediction Table */}
      <div className="card">
        <div className="card-header">
          <h3 className="text-sm font-semibold text-gray-800">Area-wise Prediction Details</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Area</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Predicted Demand</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Trend</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Priority</th>
              </tr>
            </thead>
            <tbody>
              {mockPredictions.areaWise.map((area, idx) => (
                <tr key={idx} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">{area.area}</td>
                  <td className="px-4 py-3 text-gray-600">{area.demand.toLocaleString()} L</td>
                  <td className="px-4 py-3">
                    <div className={`flex items-center gap-1.5 ${trendColors[area.trend]}`}>
                      {trendIcons[area.trend]}
                      <span className="text-xs font-medium capitalize">{area.trend}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`badge ${area.priority === 'high' ? 'bg-red-50 text-red-700 border border-red-200' : area.priority === 'normal' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-gray-100 text-gray-600 border border-gray-200'}`}>
                      {area.priority.charAt(0).toUpperCase() + area.priority.slice(1)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Note */}
      <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
        <p className="text-xs text-blue-700">
          <strong>Note:</strong> Predictions are generated by the ML model based on historical demand patterns, weather data, seasonal trends, and regional factors. Prediction accuracy depends on the quality and quantity of training data available from the backend.
        </p>
      </div>
    </div>
  );
}
