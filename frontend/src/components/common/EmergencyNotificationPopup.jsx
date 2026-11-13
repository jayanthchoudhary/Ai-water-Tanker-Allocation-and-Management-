import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertOctagon, X, Zap, ExternalLink, Volume2, VolumeX, MapPin, Clock } from 'lucide-react';

/**
 * Modern synthesized dual-tone emergency chime using Web Audio API.
 * Clean, lightweight, and requires no external MP3 files.
 */
export function playEmergencySound() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    const triggerTone = (freq, delaySec, durationSec) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + delaySec);

      gain.gain.setValueAtTime(0.2, ctx.currentTime + delaySec);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delaySec + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(ctx.currentTime + delaySec);
      osc.stop(ctx.currentTime + delaySec + durationSec);
    };

    triggerTone(880, 0, 0.18);
    triggerTone(660, 0.22, 0.28);
    triggerTone(990, 0.55, 0.35);
  } catch (err) {
    // Gracefully ignore if browser blocks audio before user interaction
  }
}

/**
 * Emergency Notification Popup Component
 * Displays for 5-10 seconds with progress bar, countdown, audio alert, and direct actions.
 */
export default function EmergencyNotificationPopup({
  order,
  duration = 8000, // 8 seconds (in the 5-10s range)
  onClose,
  playSound = true,
}) {
  const navigate = useNavigate();
  const [timeLeft, setTimeLeft] = useState(duration);
  const [isPaused, setIsPaused] = useState(false);
  const [muted, setMuted] = useState(!playSound);
  const soundPlayedRef = useRef(false);

  useEffect(() => {
    if (!soundPlayedRef.current && playSound) {
      playEmergencySound();
      soundPlayedRef.current = true;
    }
  }, [playSound]);

  useEffect(() => {
    if (isPaused || timeLeft <= 0) {
      if (timeLeft <= 0 && onClose) {
        onClose();
      }
      return;
    }

    const interval = 100; // Update every 100ms for smooth progress
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        const next = prev - interval;
        if (next <= 0) {
          clearInterval(timer);
          return 0;
        }
        return next;
      });
    }, interval);

    return () => clearInterval(timer);
  }, [isPaused, timeLeft, onClose]);

  if (!order) return null;

  const secondsRemaining = Math.max(1, Math.ceil(timeLeft / 1000));
  const progressPercent = Math.max(0, (timeLeft / duration) * 100);

  const handleAllocate = () => {
    if (onClose) onClose();
    navigate('/admin/allocations');
  };

  const handleViewOrder = () => {
    if (onClose) onClose();
    navigate('/admin/orders');
  };

  return (
    <div
      role="alert"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="fixed top-5 right-5 z-50 max-w-md w-[92vw] sm:w-[420px] bg-white rounded-2xl shadow-2xl border-2 border-red-500 overflow-hidden transform transition-all duration-300 animate-in slide-in-from-top-4"
      style={{
        boxShadow: '0 20px 40px -10px rgba(220, 38, 38, 0.35), 0 0 0 4px rgba(239, 68, 68, 0.2)',
      }}
    >
      {/* Red Alert Header */}
      <div className="bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative flex items-center justify-center">
            <span className="absolute inline-flex h-full w-full rounded-full bg-white opacity-40 animate-ping" />
            <div className="relative p-1.5 bg-white/20 rounded-lg">
              <AlertOctagon size={18} className="text-white animate-pulse" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold tracking-widest uppercase bg-black/30 px-2 py-0.5 rounded-full">
                EMERGENCY ALERT
              </span>
              <span className="text-[11px] text-red-100 flex items-center gap-1">
                <Clock size={11} /> {isPaused ? 'Paused' : `${secondsRemaining}s`}
              </span>
            </div>
            <h4 className="text-sm font-bold tracking-tight">Critical Order Detected</h4>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (!muted) setMuted(true);
              else {
                playEmergencySound();
                setMuted(false);
              }
            }}
            title={muted ? 'Unmute alert tone' : 'Mute alert tone'}
            className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Dismiss notification"
            className="p-1.5 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Body Details */}
      <div className="p-4 space-y-3 bg-red-50/30">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-navy-800 bg-navy-100 px-2 py-0.5 rounded">
                {order.id}
              </span>
              <span className="text-xs font-semibold text-gray-800">{order.customerName}</span>
            </div>
            <p className="text-xs font-bold text-red-700 mt-1 flex items-center gap-1.5">
              <span>{order.quantity?.toLocaleString()} Liters</span>
              <span className="text-gray-400 font-normal">·</span>
              <span className="text-gray-700 font-medium">{order.purpose}</span>
            </p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-red-700 bg-red-100 border border-red-300 px-2 py-1 rounded-md">
            Priority 1
          </span>
        </div>

        {/* Address */}
        <div className="flex items-start gap-1.5 text-xs text-gray-600 bg-white p-2 rounded-lg border border-gray-200">
          <MapPin size={14} className="text-red-500 shrink-0 mt-0.5" />
          <span className="line-clamp-1">{order.location?.address || 'Address on record'}</span>
        </div>

        {/* Reason / Notes */}
        {(order.emergencyReason || order.notes) && (
          <div className="text-[11px] text-red-900 bg-red-100/70 p-2 rounded-lg border border-red-200 line-clamp-2">
            <span className="font-semibold text-red-950">AI Detection: </span>
            {order.emergencyReason || order.notes}
          </div>
        )}

        {/* Actions */}
        <div className="pt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={handleAllocate}
            className="flex-1 btn btn-sm bg-red-600 hover:bg-red-700 text-white font-semibold py-2 shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Zap size={14} /> Immediate Dispatch
          </button>
          <button
            type="button"
            onClick={handleViewOrder}
            className="btn btn-sm btn-secondary py-2 flex items-center gap-1 cursor-pointer"
          >
            <ExternalLink size={13} /> View
          </button>
        </div>
      </div>

      {/* Animated Countdown Progress Bar (5-10s visual timer) */}
      <div className="w-full bg-gray-200 h-1.5 overflow-hidden">
        <div
          className={`h-full transition-all duration-100 ${
            progressPercent > 30 ? 'bg-red-600' : 'bg-red-800'
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>
    </div>
  );
}

