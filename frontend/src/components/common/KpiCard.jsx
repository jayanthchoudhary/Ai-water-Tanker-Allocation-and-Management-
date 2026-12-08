import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

export default function KpiCard({ title, value, subtitle, icon: Icon, trend, trendValue, color = 'navy' }) {
  const palette = {
    navy:   { iconBg: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200/80', bar: 'from-slate-700 to-slate-900' },
    green:  { iconBg: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/70', bar: 'from-emerald-500 to-teal-500' },
    orange: { iconBg: 'bg-amber-50 text-amber-600 ring-1 ring-amber-200/70', bar: 'from-amber-400 to-orange-500' },
    red:    { iconBg: 'bg-rose-50 text-rose-600 ring-1 ring-rose-200/70', bar: 'from-rose-500 to-red-600' },
    blue:   { iconBg: 'bg-blue-50 text-blue-600 ring-1 ring-blue-200/70', bar: 'from-blue-500 to-indigo-600' },
    purple: { iconBg: 'bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70', bar: 'from-indigo-500 to-violet-600' },
  };

  const trendColors = {
    up: 'text-emerald-600',
    down: 'text-rose-600',
    neutral: 'text-slate-500',
  };

  const c = palette[color] || palette.navy;
  const TrendIcon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : Minus;

  return (
    <div className="card relative overflow-hidden p-5 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
      <div className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${c.bar}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider truncate">{title}</p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 tracking-tight tabular-nums">{value}</p>
          {subtitle && <p className="mt-1 text-[11px] text-slate-500 truncate">{subtitle}</p>}
          {trend && (
            <div className={`mt-2 flex items-center gap-1 text-xs font-semibold ${trendColors[trend]}`}>
              <TrendIcon size={14} />
              <span>{trendValue}</span>
            </div>
          )}
        </div>
        {Icon && (
          <div className={`p-2.5 rounded-xl shadow-sm shrink-0 ${c.iconBg}`}>
            <Icon size={20} strokeWidth={2} />
          </div>
        )}
      </div>
    </div>
  );
}
