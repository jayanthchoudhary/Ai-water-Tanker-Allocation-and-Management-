import { AlertTriangle } from 'lucide-react';

export default function PriorityBadge({ priority }) {
  const config = {
    critical: { label: 'Critical', className: 'bg-rose-100 text-rose-800 border border-rose-200', icon: true },
    emergency: { label: 'Emergency', className: 'bg-rose-100 text-rose-800 border border-rose-200', icon: true },
    high: { label: 'High', className: 'bg-orange-50 text-orange-700 border border-orange-200', icon: false },
    normal: { label: 'Normal', className: 'bg-slate-100 text-slate-700 border border-slate-200', icon: false },
    low: { label: 'Low', className: 'bg-slate-50 text-slate-500 border border-slate-200', icon: false },
  };

  const c = config[priority] || config.normal;

  return (
    <span className={`badge ${c.className}`}>
      {c.icon && <AlertTriangle size={11} className="mr-1 shrink-0" />}
      {c.label}
    </span>
  );
}
