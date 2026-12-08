/**
 * AquaFlow emblem in Midnight Obsidian (#0F172A), Sapphire Sky (#38BDF8 -> #2563EB), and Crisp White.
 * Displays only the geometric emblem and project name.
 */
export default function BrandLogo({ size = 38, showText = false, darkText = false }) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-sm"
        aria-label="AquaFlow Logo"
      >
        <defs>
          <linearGradient id="afPremiumBg" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
          <linearGradient id="afSapphireDrop" x1="20" y1="14" x2="46" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
        </defs>

        <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#afPremiumBg)" stroke="#334155" strokeWidth="1.5" />
        <path
          d="M32 14C32 14 18 28.5 18 38C18 45.732 24.268 52 32 52C39.732 52 46 45.732 46 38C46 28.5 32 14 32 14Z"
          fill="url(#afSapphireDrop)"
        />
        <path
          d="M21.5 40.5C24.8 37.8 28.3 37.8 32 40.5C35.7 43.2 39.2 43.2 42.5 40.5C41.3 45.9 37.1 49.5 32 49.5C26.9 49.5 22.7 45.9 21.5 40.5Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
        />
        <circle cx="27.5" cy="29.5" r="2" fill="#FFFFFF" fillOpacity="0.88" />
      </svg>

      {showText && (
        <span className={`text-[17px] font-extrabold tracking-tight ${darkText ? 'text-slate-900' : 'text-white'}`}>
          AquaFlow
        </span>
      )}
    </div>
  );
}
