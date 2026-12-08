export default function StatusBadge({ status, size = 'default' }) {
  const statusConfig = {
    pending: { label: 'Pending', className: 'bg-amber-50 text-amber-700 border border-amber-200/80', dot: 'bg-amber-500' },
    allocated: { label: 'Allocated', className: 'bg-blue-50 text-blue-700 border border-blue-200/80', dot: 'bg-blue-500' },
    confirmed: { label: 'Confirmed', className: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80', dot: 'bg-indigo-500' },
    in_transit: { label: 'In Transit', className: 'bg-sky-50 text-sky-700 border border-sky-200/80', dot: 'bg-sky-500 animate-pulse' },
    en_route_delivery: { label: 'En Route', className: 'bg-sky-50 text-sky-700 border border-sky-200/80', dot: 'bg-sky-500 animate-pulse' },
    en_route_pickup: { label: 'To Pickup', className: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80', dot: 'bg-indigo-500 animate-pulse' },
    delivered: { label: 'Delivered', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80', dot: 'bg-emerald-500' },
    completed: { label: 'Completed', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80', dot: 'bg-emerald-500' },
    cancelled: { label: 'Cancelled', className: 'bg-slate-100 text-slate-600 border border-slate-200', dot: 'bg-slate-400' },
    failed: { label: 'Failed', className: 'bg-rose-50 text-rose-700 border border-rose-200', dot: 'bg-rose-500' },

    available: { label: 'Available', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80', dot: 'bg-emerald-500' },
    assigned: { label: 'Assigned', className: 'bg-blue-50 text-blue-700 border border-blue-200/80', dot: 'bg-blue-500' },
    scheduled: { label: 'Scheduled', className: 'bg-blue-50 text-blue-700 border border-blue-200/80', dot: 'bg-blue-500' },
    maintenance: { label: 'Maintenance', className: 'bg-orange-50 text-orange-700 border border-orange-200/80', dot: 'bg-orange-500' },
    under_maintenance: { label: 'Maintenance', className: 'bg-orange-50 text-orange-700 border border-orange-200/80', dot: 'bg-orange-500' },
    offline: { label: 'Offline', className: 'bg-slate-100 text-slate-600 border border-slate-200', dot: 'bg-slate-400' },

    on_duty: { label: 'On Duty', className: 'bg-sky-50 text-sky-700 border border-sky-200/80', dot: 'bg-sky-500' },
    on_delivery: { label: 'On Delivery', className: 'bg-sky-50 text-sky-700 border border-sky-200/80', dot: 'bg-sky-500 animate-pulse' },
    off_duty: { label: 'Off Duty', className: 'bg-slate-100 text-slate-600 border border-slate-200', dot: 'bg-slate-400' },
    on_leave: { label: 'On Leave', className: 'bg-amber-50 text-amber-700 border border-amber-200/80', dot: 'bg-amber-500' },

    picked_up: { label: 'Picked Up', className: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80', dot: 'bg-indigo-500' },
    at_pickup: { label: 'At Pickup', className: 'bg-indigo-50 text-indigo-700 border border-indigo-200/80', dot: 'bg-indigo-500' },
    arrived: { label: 'Arrived', className: 'bg-teal-50 text-teal-700 border border-teal-200/80', dot: 'bg-teal-500' },

    recommended: { label: 'Recommended', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80', dot: 'bg-emerald-500' },
    insufficient_resources: { label: 'Insufficient', className: 'bg-rose-50 text-rose-700 border border-rose-200', dot: 'bg-rose-500' },
    approved: { label: 'Approved', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200/80', dot: 'bg-emerald-500' },
    active: { label: 'Active', className: 'bg-blue-50 text-blue-700 border border-blue-200/80', dot: 'bg-blue-500' },
    inactive: { label: 'Inactive', className: 'bg-slate-100 text-slate-600 border border-slate-200', dot: 'bg-slate-400' },
  };

  const config = statusConfig[status] || {
    label: String(status || 'Unknown').replace(/_/g, ' '),
    className: 'bg-slate-100 text-slate-600 border border-slate-200',
    dot: 'bg-slate-400',
  };
  const sizeClass = size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs';

  return (
    <span className={`badge gap-1.5 ${config.className} ${sizeClass}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${config.dot}`} />
      {config.label}
    </span>
  );
}
