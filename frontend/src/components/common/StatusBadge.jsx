export default function StatusBadge({ status, size = 'default' }) {
  const statusConfig = {
    // Order statuses
    pending: { label: 'Pending', className: 'bg-amber-50 text-amber-700 border border-amber-200' },
    allocated: { label: 'Allocated', className: 'bg-blue-50 text-blue-700 border border-blue-200' },
    confirmed: { label: 'Confirmed', className: 'bg-indigo-50 text-indigo-700 border border-indigo-200' },
    in_transit: { label: 'In Transit', className: 'bg-sky-50 text-sky-700 border border-sky-200' },
    delivered: { label: 'Delivered', className: 'bg-green-50 text-green-700 border border-green-200' },
    cancelled: { label: 'Cancelled', className: 'bg-gray-100 text-gray-600 border border-gray-200' },

    // Tanker statuses
    available: { label: 'Available', className: 'bg-green-50 text-green-700 border border-green-200' },
    assigned: { label: 'Assigned', className: 'bg-blue-50 text-blue-700 border border-blue-200' },
    maintenance: { label: 'Maintenance', className: 'bg-orange-50 text-orange-700 border border-orange-200' },
    offline: { label: 'Offline', className: 'bg-gray-100 text-gray-600 border border-gray-200' },

    // Driver statuses
    on_duty: { label: 'On Duty', className: 'bg-green-50 text-green-700 border border-green-200' },
    on_delivery: { label: 'On Delivery', className: 'bg-sky-50 text-sky-700 border border-sky-200' },
    off_duty: { label: 'Off Duty', className: 'bg-gray-100 text-gray-600 border border-gray-200' },
    on_leave: { label: 'On Leave', className: 'bg-amber-50 text-amber-700 border border-amber-200' },

    // Delivery statuses
    picked_up: { label: 'Picked Up', className: 'bg-indigo-50 text-indigo-700 border border-indigo-200' },
    arrived: { label: 'Arrived', className: 'bg-teal-50 text-teal-700 border border-teal-200' },

    // Allocation
    recommended: { label: 'Recommended', className: 'bg-green-50 text-green-700 border border-green-200' },
    insufficient_resources: { label: 'Insufficient', className: 'bg-red-50 text-red-700 border border-red-200' },
    approved: { label: 'Approved', className: 'bg-green-50 text-green-700 border border-green-200' },
    active: { label: 'Active', className: 'bg-blue-50 text-blue-700 border border-blue-200' },
    inactive: { label: 'Inactive', className: 'bg-gray-100 text-gray-600 border border-gray-200' },
  };

  const config = statusConfig[status] || { label: status, className: 'bg-gray-100 text-gray-600 border border-gray-200' };
  const sizeClass = size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs';

  return (
    <span className={`badge ${config.className} ${sizeClass}`}>
      {config.label}
    </span>
  );
}
