import { Menu, Bell, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useState } from 'react';

export default function Topbar({ onMenuClick }) {
  const { user } = useAuth();
  const [showNotif, setShowNotif] = useState(false);

  const notifications = [
    { id: 1, text: 'Emergency order ORD-2026-010 requires immediate attention', time: '2 min ago', urgent: true },
    { id: 2, text: 'Tanker TK-003 maintenance completed', time: '15 min ago', urgent: false },
    { id: 3, text: 'Delivery DEL-002 is en route to destination', time: '30 min ago', urgent: false },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
      <div className="flex items-center justify-between h-14 px-4 lg:px-7">
        {/* Left */}
        <div className="flex items-center gap-3">
          <button onClick={onMenuClick} className="lg:hidden p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer">
            <Menu size={20} />
          </button>
          <div className="hidden md:flex items-center gap-2.5 bg-slate-100/75 hover:bg-slate-100 rounded-xl px-3.5 py-2 border border-slate-200/80 w-80 transition-colors focus-within:bg-white focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/12">
            <Search size={15} className="text-slate-400 shrink-0" />
            <input
              type="text"
              placeholder="Search orders, tankers, drivers..."
              className="bg-transparent text-xs font-medium outline-none w-full text-slate-800 placeholder:text-slate-400"
            />
          </div>
        </div>

        {/* Right */}
        <div className="flex items-center gap-2.5">
          <span className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-700">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Operations Live
          </span>

          <div className="relative">
            <button
              onClick={() => setShowNotif(!showNotif)}
              className="relative p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell size={18} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full ring-2 ring-white" />
            </button>

            {showNotif && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowNotif(false)} />
                <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-xl ring-1 ring-black/5 border border-slate-200/80 z-50 overflow-hidden page-enter">
                  <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Alerts &amp; Updates</h4>
                    <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">
                      {notifications.length} recent
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {notifications.map(n => (
                      <div key={n.id} className="px-4 py-3 hover:bg-slate-50 cursor-pointer transition-colors">
                        <div className="flex items-start gap-2.5">
                          <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.urgent ? 'bg-rose-500' : 'bg-blue-500'}`} />
                          <div>
                            <p className="text-xs text-slate-700 leading-relaxed">{n.text}</p>
                            <p className="text-[10px] text-slate-400 mt-1">{n.time}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2.5 pl-3 ml-1 border-l border-slate-200">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center text-white font-bold text-xs shadow-xs">
              {user?.name?.charAt(0)?.toUpperCase() || 'U'}
            </div>
            <div className="hidden md:block leading-tight">
              <p className="text-xs font-semibold text-slate-800">{user?.name}</p>
              <p className="text-[10px] font-medium text-slate-400 capitalize">{user?.role}</p>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
