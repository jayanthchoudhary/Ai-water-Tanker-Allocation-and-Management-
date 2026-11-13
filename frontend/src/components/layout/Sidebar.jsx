import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard, ClipboardList, Truck, Users, Zap, MapPin,
  Brain, Package, BarChart3, Settings, UserCircle, Plus,
  History, Navigation, CheckSquare, LogOut, Droplets, X, Compass
} from 'lucide-react';

const adminNav = [
  { label: 'Dashboard', path: '/admin', icon: LayoutDashboard },
  { label: 'Orders', path: '/admin/orders', icon: ClipboardList },
  { label: 'Tankers', path: '/admin/tankers', icon: Truck },
  { label: 'Drivers', path: '/admin/drivers', icon: Users },
  { label: 'Allocations', path: '/admin/allocations', icon: Zap },
  { label: 'Live Tracking', path: '/admin/tracking', icon: MapPin },
  { label: 'AI Predictions', path: '/admin/predictions', icon: Brain },
  { label: 'Deliveries', path: '/admin/deliveries', icon: Package },
  { label: 'Analytics', path: '/admin/analytics', icon: BarChart3 },
  { label: 'Users', path: '/admin/users', icon: UserCircle },
  { label: 'Settings', path: '/admin/settings', icon: Settings },
];

const operatorNav = [
  { label: 'Regional Hub', path: '/operator', icon: Compass },
  { label: 'Zone Orders', path: '/operator/orders', icon: ClipboardList },
  { label: 'Zone Fleet', path: '/operator/fleet', icon: Truck },
  { label: 'Profile', path: '/operator/profile', icon: UserCircle },
];

const customerNav = [
  { label: 'Dashboard', path: '/customer', icon: LayoutDashboard },
  { label: 'Create Order', path: '/customer/create-order', icon: Plus },
  { label: 'My Orders', path: '/customer/orders', icon: ClipboardList },
  { label: 'Track Delivery', path: '/customer/track', icon: MapPin },
  { label: 'History', path: '/customer/history', icon: History },
  { label: 'Profile', path: '/customer/profile', icon: UserCircle },
];

const driverNav = [
  { label: 'Dashboard', path: '/driver', icon: LayoutDashboard },
  { label: 'Assigned Deliveries', path: '/driver/deliveries', icon: Package },
  { label: 'Route & Map', path: '/driver/route', icon: Navigation },
  { label: 'Update Status', path: '/driver/update-status', icon: CheckSquare },
  { label: 'History', path: '/driver/history', icon: History },
  { label: 'Profile', path: '/driver/profile', icon: UserCircle },
];

const navByRole = { admin: adminNav, operator: operatorNav, customer: customerNav, driver: driverNav };

export default function Sidebar({ isOpen, onClose }) {
  const { user, logout } = useAuth();
  const navItems = navByRole[user?.role] || [];

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/50 z-40" onClick={onClose} />
      )}

      <aside className={`
        fixed top-0 left-0 bottom-0 w-64 bg-sidebar-bg z-50
        transform transition-transform duration-200 ease-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        lg:translate-x-0 lg:static lg:z-auto
        flex flex-col
      `}>
        {/* Brand */}
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
          <div className="p-2 bg-white/10 rounded-lg">
            <Droplets size={22} className="text-blue-300" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-tight">AquaFlow</h1>
            <p className="text-[10px] text-sidebar-text uppercase tracking-wider">Water Tanker Mgmt</p>
          </div>
          <button onClick={onClose} className="lg:hidden ml-auto p-1 text-sidebar-text hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-3">
          <div className="space-y-0.5">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/admin' || item.path === '/operator' || item.path === '/customer' || item.path === '/driver'}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-sidebar-active text-sidebar-text-active'
                      : 'text-sidebar-text hover:bg-sidebar-hover hover:text-sidebar-text-active'
                  }`
                }
              >
                <item.icon size={18} strokeWidth={1.8} />
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>

        {/* User section */}
        <div className="border-t border-white/10 px-4 py-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center text-white font-semibold text-sm">
              {user?.name?.charAt(0) || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-white truncate">{user?.name}</p>
              <p className="text-[10px] text-sidebar-text capitalize">
                {user?.role} {user?.zone ? `• ${user.zone}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-sidebar-text hover:text-white hover:bg-sidebar-hover rounded-lg transition-colors cursor-pointer"
          >
            <LogOut size={16} />
            Sign Out
          </button>
        </div>
      </aside>
    </>
  );
}
