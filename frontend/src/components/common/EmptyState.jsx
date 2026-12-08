import { Inbox } from 'lucide-react';

export default function EmptyState({ title = 'No data found', message = 'There are no items to display.', icon: Icon = Inbox, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-4 text-center card border-dashed border-slate-300 bg-white/70">
      <div className="p-4 bg-gradient-to-br from-slate-100 to-sky-50 border border-slate-200/70 rounded-2xl mb-4 shadow-xs">
        <Icon size={28} className="text-navy-500" />
      </div>
      <h3 className="text-base font-bold text-slate-800">{title}</h3>
      <p className="mt-1 text-sm text-slate-500 max-w-sm">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
