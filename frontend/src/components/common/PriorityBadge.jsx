import { AlertTriangle } from 'lucide-react';

export default function PriorityBadge({ priority }) {
  const config = {
    emergency: { label: 'Emergency', className: 'bg-red-100 text-red-800 border border-red-200', icon: true },
    high: { label: 'High', className: 'bg-orange-50 text-orange-700 border border-orange-200', icon: false },
    normal: { label: 'Normal', className: 'bg-gray-100 text-gray-600 border border-gray-200', icon: false },
    low: { label: 'Low', className: 'bg-slate-50 text-slate-500 border border-slate-200', icon: false },
  };

  const c = config[priority] || config.normal;

  return (
    <span className={`badge ${c.className}`}>
      {c.icon && <AlertTriangle size={11} className="mr-1" />}
      {c.label}
    </span>
  );
}
