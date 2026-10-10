import { MapPin } from 'lucide-react';

export default function MapContainer({ markers = [], height = '400px', children }) {
  return (
    <div
      className="relative bg-navy-50 rounded-lg border border-gray-200 overflow-hidden"
      style={{ height }}
    >
      {/* Map placeholder - ready for Google Maps integration */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {/* Grid pattern background */}
        <div className="absolute inset-0 opacity-10"
          style={{
            backgroundImage: `
              linear-gradient(rgba(16,42,67,0.3) 1px, transparent 1px),
              linear-gradient(90deg, rgba(16,42,67,0.3) 1px, transparent 1px)
            `,
            backgroundSize: '40px 40px',
          }}
        />

        {/* Simulated map markers */}
        {markers.length > 0 && (
          <div className="absolute inset-0">
            {markers.map((marker, idx) => (
              <div
                key={idx}
                className="absolute flex flex-col items-center"
                style={{
                  left: `${15 + (idx * 18) % 70}%`,
                  top: `${20 + (idx * 23) % 55}%`,
                }}
              >
                <div className={`p-1.5 rounded-full shadow-md ${marker.active ? 'bg-navy-700 text-white' : 'bg-white text-navy-600 border border-navy-200'}`}>
                  <MapPin size={16} />
                </div>
                <div className="mt-1 px-2 py-0.5 bg-white rounded shadow text-[10px] font-medium text-navy-800 whitespace-nowrap border border-gray-100">
                  {marker.label}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Center content */}
        {!markers.length && (
          <div className="relative z-10 text-center">
            <div className="p-4 bg-white rounded-full shadow-md mb-3 mx-auto w-fit">
              <MapPin size={28} className="text-navy-400" />
            </div>
            <p className="text-sm font-medium text-navy-600">Map View</p>
            <p className="text-xs text-navy-400 mt-1">Google Maps integration ready</p>
          </div>
        )}
      </div>

      {/* Overlay content */}
      {children && (
        <div className="absolute bottom-0 left-0 right-0 z-10">
          {children}
        </div>
      )}
    </div>
  );
}
