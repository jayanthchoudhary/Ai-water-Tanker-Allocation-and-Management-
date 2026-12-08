import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildMarkerIcon(marker) {
  const type = marker.type || (marker.active ? 'tanker' : 'customer');
  let bg = '#102a43';
  let border = '#ffffff';
  let badgeText = '';
  let iconSvg = '';

  if (type === 'tanker' || type === 'driver') {
    bg = marker.hasLiveGps ? '#1d4ed8' : (marker.active ? '#2563eb' : '#0F172A');
    iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`;
  } else if (type === 'depot') {
    bg = '#059669';
    iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/></svg>`;
  } else if (type === 'emergency') {
    bg = '#dc2626';
    badgeText = marker.stopNumber ? `#${marker.stopNumber}` : '!';
    iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
  } else {
    bg = '#059669';
    badgeText = marker.stopNumber ? `#${marker.stopNumber}` : '';
    iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
  }

  const pulseRing = (marker.active || marker.hasLiveGps) && (type === 'tanker' || type === 'driver')
    ? `<span style="position:absolute;inset:-6px;border-radius:9999px;border:2.5px solid #22c55e;opacity:0.75;animation:ping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span>`
    : '';
  const gpsDot = marker.hasLiveGps
    ? `<span title="Live GPS" style="position:absolute;top:-2px;right:-2px;width:10px;height:10px;border-radius:9999px;background:#22c55e;border:2px solid white;"></span>`
    : '';
  const stopBadge = badgeText
    ? `<span style="position:absolute;top:-6px;right:-8px;min-width:18px;height:18px;padding:0 4px;border-radius:9999px;background:#111827;color:white;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;border:1.5px solid white;">${escapeHtml(badgeText)}</span>`
    : '';

  const html = `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
      <div style="position:relative;width:32px;height:32px;border-radius:9999px;background:${bg};border:2.5px solid ${border};box-shadow:0 3px 8px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;">
        ${pulseRing}
        ${iconSvg}
        ${gpsDot}
        ${stopBadge}
      </div>
      ${marker.label ? `<div style="margin-top:3px;padding:1px 6px;border-radius:4px;background:rgba(255,255,255,0.95);border:1px solid #e5e7eb;box-shadow:0 1px 3px rgba(0,0,0,0.12);font-size:10px;font-weight:600;color:#102a43;white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(marker.label)}</div>` : ''}
    </div>
  `;

  return L.divIcon({
    className: 'aquaflow-leaflet-marker',
    html,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export default function MapContainer({
  markers = [],
  routes = [],
  center = [12.9141, 77.6446],
  zoom = 12,
  height = '420px',
  onMapClick = null,
  onMarkerClick = null,
  children,
}) {
  const mapRootRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersRef = useRef(null);
  const onMapClickRef = useRef(onMapClick);
  const onMarkerClickRef = useRef(onMarkerClick);

  onMapClickRef.current = onMapClick;
  onMarkerClickRef.current = onMarkerClick;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapRootRef.current || mapInstanceRef.current) return;

    const map = L.map(mapRootRef.current, {
      center,
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.featureGroup().addTo(map);
    mapInstanceRef.current = map;
    layersRef.current = layerGroup;

    map.on('click', (e) => {
      if (onMapClickRef.current) {
        onMapClickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    });

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 180);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapInstanceRef.current = null;
      layersRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-render routes & markers whenever data updates
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layerGroup = layersRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    const boundsPoints = [];

    // 1. Render OSRM road route polylines
    routes.forEach((route, idx) => {
      const coords = Array.isArray(route.coordinates) ? route.coordinates : [];
      if (coords.length < 2) return;

      const palette = ['#2563eb', '#059669', '#7c3aed', '#d97706', '#0891b2', '#db2777'];
      const color = route.color || palette[idx % palette.length];
      const polyline = L.polyline(coords, {
        color,
        weight: route.active ? 5 : 4,
        opacity: route.active ? 0.92 : 0.78,
        dashArray: route.dashArray || null,
      });

      const popupLines = [
        `<div style="font-size:12px;min-width:170px;">`,
        `<div style="font-weight:700;color:#102a43;margin-bottom:4px;">${escapeHtml(route.label || 'Optimized Route')}</div>`,
        route.distanceKm !== undefined ? `<div><strong>Distance:</strong> ${escapeHtml(route.distanceKm)} km</div>` : '',
        route.travelMin !== undefined ? `<div><strong>Est. Time:</strong> ${escapeHtml(route.travelMin)} min</div>` : '',
        route.status ? `<div><strong>Status:</strong> ${escapeHtml(String(route.status).replace(/_/g, ' '))}</div>` : '',
        `</div>`,
      ].join('');
      polyline.bindPopup(popupLines);
      polyline.addTo(layerGroup);

      coords.forEach((pt) => {
        if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
          boundsPoints.push([pt[0], pt[1]]);
        }
      });
    });

    // 2. Render Tanker / Customer / Depot markers
    markers.forEach((marker) => {
      const lat = Number(marker.lat);
      const lng = Number(marker.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const leafletMarker = L.marker([lat, lng], {
        icon: buildMarkerIcon(marker),
        draggable: Boolean(marker.draggable),
      });

      const detailItems = [];
      if (marker.title || marker.label) {
        detailItems.push(`<div style="font-weight:700;color:#102a43;margin-bottom:3px;">${escapeHtml(marker.title || marker.label)}</div>`);
      }
      if (marker.subtitle) {
        detailItems.push(`<div style="color:#4b5563;margin-bottom:4px;">${escapeHtml(marker.subtitle)}</div>`);
      }
      if (marker.details && typeof marker.details === 'object') {
        Object.entries(marker.details).forEach(([k, v]) => {
          if (v !== null && v !== undefined && v !== '') {
            detailItems.push(`<div><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</div>`);
          }
        });
      }
      detailItems.push(`<div style="margin-top:4px;font-size:10px;color:#6b7280;font-family:monospace;">${lat.toFixed(5)}, ${lng.toFixed(5)}</div>`);

      leafletMarker.bindPopup(`<div style="font-size:12px;min-width:170px;">${detailItems.join('')}</div>`);
      leafletMarker.on('click', () => {
        if (onMarkerClickRef.current) onMarkerClickRef.current(marker);
      });
      if (marker.draggable && typeof marker.onDragEnd === 'function') {
        leafletMarker.on('dragend', (evt) => {
          const pos = evt.target.getLatLng();
          marker.onDragEnd({
            lat: Number(pos.lat.toFixed(6)),
            lng: Number(pos.lng.toFixed(6)),
          });
        });
      }

      leafletMarker.addTo(layerGroup);
      if (marker.openPopup) {
        leafletMarker.openPopup();
      }
      boundsPoints.push([lat, lng]);
    });

    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], zoom || 15, { animate: true });
    } else if (boundsPoints.length > 1) {
      map.fitBounds(boundsPoints, { padding: [45, 45], maxZoom: 15 });
    }
  }, [markers, routes, zoom]);

  return (
    <div
      className="relative rounded-xl border border-gray-200 overflow-hidden bg-navy-50 isolate"
      style={{ height }}
    >
      <div ref={mapRootRef} className="w-full h-full" />

      {/* Attribution / Engine pill */}
      <div className="pointer-events-none absolute top-3 right-3 z-[450] px-2.5 py-1 rounded-md bg-white/90 backdrop-blur border border-gray-200 shadow-sm text-[10px] font-semibold text-navy-700">
        OpenStreetMap · Leaflet · OSRM
      </div>

      {/* Overlay content */}
      {children && (
        <div className="absolute bottom-0 left-0 right-0 z-[450]">
          {children}
        </div>
      )}
    </div>
  );
}
