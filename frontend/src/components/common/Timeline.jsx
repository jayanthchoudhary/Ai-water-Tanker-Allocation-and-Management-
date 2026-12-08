import { CheckCircle, Circle, Clock } from 'lucide-react';

function formatTimelineTime(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function Timeline({ items, steps }) {
  const list = items?.length ? items : steps;
  if (!list?.length) return null;

  return (
    <div className="relative">
      {list.map((item, idx) => {
        const isLast = idx === list.length - 1;
        const isCompleted = !isLast;

        return (
          <div key={idx} className="flex gap-3 pb-6 last:pb-0">
            {/* Line + dot */}
            <div className="flex flex-col items-center">
              {isCompleted ? (
                <CheckCircle size={18} className="text-green-500 flex-shrink-0" />
              ) : (
                <div className="relative">
                  <Circle size={18} className="text-navy-400 flex-shrink-0" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-2 h-2 bg-navy-400 rounded-full animate-pulse" />
                  </div>
                </div>
              )}
              {!isLast && <div className="w-px h-full bg-gray-200 mt-1" />}
            </div>
            {/* Content */}
            <div className="flex-1 -mt-0.5">
              <p className="text-sm font-medium text-gray-800 capitalize">{(item.status || item.label)?.replace(/_/g, ' ')}</p>
              {item.note && <p className="text-xs text-gray-500 mt-0.5">{item.note}</p>}
              {item.time && (
                <div className="flex items-center gap-1 mt-1 text-xs text-gray-400">
                  <Clock size={11} />
                  {formatTimelineTime(item.time)}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
