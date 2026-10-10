import { useState } from 'react';
import { Calendar, Download } from 'lucide-react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { mockAnalytics } from '../../data/mockData';

const COLORS = ['#102a43', '#334e68', '#627d98', '#829ab1', '#9fb3c8', '#bcccdc', '#d9e2ec'];

export default function AdminAnalytics() {
  const [dateRange, setDateRange] = useState('6months');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Analytics & Reports</h1>
          <p className="text-sm text-gray-500">Comprehensive operational analytics</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={dateRange} onChange={e => setDateRange(e.target.value)} className="form-select w-auto text-sm">
            <option value="7days">Last 7 Days</option>
            <option value="30days">Last 30 Days</option>
            <option value="6months">Last 6 Months</option>
            <option value="1year">Last Year</option>
          </select>
          <button className="btn btn-secondary btn-sm"><Download size={14} /> Export</button>
        </div>
      </div>

      {/* Order Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <div className="card-header"><h3 className="text-sm font-semibold text-gray-800">Order Trends</h3></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={mockAnalytics.orderTrends} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="orders" fill="#102a43" name="Total Orders" radius={[4, 4, 0, 0]} />
                <Bar dataKey="delivered" fill="#16a34a" name="Delivered" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cancelled" fill="#dc2626" name="Cancelled" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3 className="text-sm font-semibold text-gray-800">Area-wise Demand (Liters)</h3></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={mockAnalytics.demandByArea} layout="vertical" barSize={18}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`} />
                <YAxis type="category" dataKey="area" tick={{ fontSize: 10 }} width={90} />
                <Tooltip formatter={(v) => `${v?.toLocaleString()} L`} />
                <Bar dataKey="demand" fill="#334e68" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Tanker Utilization + Delivery Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card">
          <div className="card-header"><h3 className="text-sm font-semibold text-gray-800">Tanker Utilization</h3></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={mockAnalytics.tankerUtilization}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="tanker" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} domain={[0, 100]} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="utilization" fill="#243b53" name="Utilization %" radius={[4, 4, 0, 0]} />
                <Bar dataKey="trips" fill="#829ab1" name="Trips" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h3 className="text-sm font-semibold text-gray-800">Delivery Performance</h3></div>
          <div className="card-body flex items-center">
            <ResponsiveContainer width="50%" height={220}>
              <PieChart>
                <Pie
                  data={[
                    { name: 'On Time', value: mockAnalytics.deliveryPerformance.onTime },
                    { name: 'Delayed', value: mockAnalytics.deliveryPerformance.delayed },
                    { name: 'Failed', value: mockAnalytics.deliveryPerformance.failed },
                  ]}
                  cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={3} dataKey="value"
                >
                  <Cell fill="#16a34a" />
                  <Cell fill="#d97706" />
                  <Cell fill="#dc2626" />
                </Pie>
                <Tooltip formatter={(v) => `${v}%`} />
              </PieChart>
            </ResponsiveContainer>
            <div className="flex-1 space-y-3">
              <Metric label="On Time" value={`${mockAnalytics.deliveryPerformance.onTime}%`} color="bg-green-500" />
              <Metric label="Delayed" value={`${mockAnalytics.deliveryPerformance.delayed}%`} color="bg-amber-500" />
              <Metric label="Failed" value={`${mockAnalytics.deliveryPerformance.failed}%`} color="bg-red-500" />
              <div className="pt-2 border-t border-gray-100">
                <p className="text-xs text-gray-500">Avg Delivery Time</p>
                <p className="text-lg font-bold text-gray-900">{mockAnalytics.deliveryPerformance.averageTime} min</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Emergency Orders */}
      <div className="card">
        <div className="card-header"><h3 className="text-sm font-semibold text-gray-800">Emergency Orders & Response Time</h3></div>
        <div className="card-body">
          <ResponsiveContainer width="100%" height={250}>
            <LineChart data={mockAnalytics.emergencyStats}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar yAxisId="left" dataKey="count" fill="#dc2626" name="Emergency Count" radius={[4, 4, 0, 0]} />
              <Line yAxisId="right" type="monotone" dataKey="avgResponseTime" stroke="#102a43" strokeWidth={2} name="Avg Response (min)" dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, color }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`w-3 h-3 rounded-full ${color}`} />
      <span className="text-xs text-gray-600 flex-1">{label}</span>
      <span className="text-sm font-bold text-gray-900">{value}</span>
    </div>
  );
}
