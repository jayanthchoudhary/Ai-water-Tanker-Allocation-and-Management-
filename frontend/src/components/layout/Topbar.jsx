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
    <header className="sticky top-0 z-30 bg-white border-b border-gray-200">
      <div className="flex items-center justify-between h-14 px-4 lg:px-6">
        {/* Left */}
        <div className="flex items-center gap-3">
          <button onClick={onMenuClick} className="lg:hidden p-2 rounded-lg hover:bg-gray-100 text-gray-600 cursor-pointer">
            <Menu size={20} />
          </button>
          <div className="hidden md:flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-1.5 border border-gray-200 w-72">
            <Search size={16} className="text-gray-400" />
            <input
              type="text"
              placeholder="Search orders, tankers, drivers..."
              className="bg-transparent text-sm outline-none w-full text-gray-700 placeholder:text-gray-400"
            />
          </div>
        </div>

        {/* Right */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              onClick={() => setShowNotif(!showNotif)}
              className="relative p-2 rounded-lg hover:bg-gray-100 text-gray-600 cursor-pointer"
            >
              <Bell size={19} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full" />
            </button>

            {showNotif && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowNotif(false)} />
                <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-xl shadow-xl border border-gray-200 z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-gray-100">
                    <h4 className="text-sm font-semibold text-gray-800">Notifications</h4>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    {notifications.map(n => (
                      <div key={n.id} className="px-4 py-3 hover:bg-gray-50 border-b border-gray-50 cursor-pointer">
                        <div className="flex items-start gap-2">
                          {n.urgent && <span className="mt-1 w-2 h-2 bg-red-500 rounded-full flex-shrink-0" />}
                          <div>
                            <p className="text-xs text-gray-700">{n.text}</p>
                            <p className="text-[10px] text-gray-400 mt-1">{n.time}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-4 py-2 text-center border-t border-gray-100">
                    <button className="text-xs text-navy-600 hover:text-navy-800 font-medium cursor-pointer">View all notifications</button>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="hidden sm:flex items-center gap-2 pl-2 ml-1 border-l border-gray-200">
            <div className="w-8 h-8 rounded-full bg-navy-100 flex items-center justify-center text-navy-700 font-semibold text-xs">
              {user?.name?.charAt(0)}
            </div>
            <div className="hidden md:block">
              <p className="text-xs font-medium text-gray-700">{user?.name}</p>
              <p className="text-[10px] text-gray-400 capitalize">{user?.role}</p>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
