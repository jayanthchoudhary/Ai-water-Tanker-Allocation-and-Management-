import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard, ClipboardList, Truck, Users, Zap, MapPin,
  Brain, Package, BarChart3, Settings, UserCircle, Plus,
  History, Navigation, CheckSquare, LogOut, X, Compass, Radio
} from 'lucide-react';
import BrandLogo from '../common/BrandLogo';

const adminNav = [
  { label: 'Dashboard', path: '/admin', icon: LayoutDashboard },
  { label: 'Orders', path: '/admin/orders', icon: ClipboardList },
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
  { label: 'Zone Tankers', path: '/operator/tankers', icon: Truck },
  { label: 'Zone Fleet', path: '/operator/fleet', icon: Users },
  { label: 'Live Tracking', path: '/operator/tracking', icon: Radio },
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
        <div className="lg:hidden fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-40" onClick={onClose} />
      )}

      <aside className={`
        fixed top-0 left-0 bottom-0 w-64 bg-gradient-to-b from-[#0B1120] via-[#0F172A] to-[#131C31] z-50
        border-r border-white/[0.06] shadow-2xl lg:shadow-none
        transform transition-transform duration-200 ease-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        lg:translate-x-0 lg:static lg:z-auto
        flex flex-col
      `}>
        {/* Brand */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-white/[0.07]">
          <BrandLogo size={36} showText />
          <button onClick={onClose} className="lg:hidden ml-auto p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3">
          <p className="px-3 mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
            {user?.role ? `${user.role} Workspace` : 'Navigation'}
          </p>
          <div className="space-y-1">
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/admin' || item.path === '/operator' || item.path === '/customer' || item.path === '/driver'}
                onClick={onClose}
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-150 ${
                    isActive
                      ? 'bg-blue-600/15 text-white font-semibold border border-blue-500/25 shadow-sm'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-blue-400" />
                    )}
                    <item.icon
                      size={17}
                      strokeWidth={isActive ? 2.1 : 1.8}
                      className={isActive ? 'text-blue-400' : 'text-slate-500 group-hover:text-slate-300 transition-colors'}
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>

        {/* User section */}
        <div className="border-t border-white/[0.07] p-3.5 bg-black/20">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.07] mb-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm shrink-0">
              {user?.name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user?.name}</p>
              <p className="text-[10px] text-slate-400 capitalize truncate">
                {user?.role} {user?.zone ? `• ${user.zone}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={logout}
            className="flex items-center justify-center gap-2 w-full px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white bg-white/[0.04] hover:bg-rose-500/15 border border-white/[0.07] hover:border-rose-400/30 rounded-xl transition-all cursor-pointer"
          >
            <LogOut size={15} />
            Sign Out
          </button>
        </div>
      </aside>
    </>
  );
}
