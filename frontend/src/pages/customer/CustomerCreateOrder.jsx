import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Droplets, MapPin, Calendar, Clock, Send, ShieldCheck, AlertOctagon, CheckCircle2, ArrowRight, Search, Compass, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { mockOrders } from '../../data/mockData';
import { classifyOrderEmergency } from '../../utils/emergencyClassifier';
import orderApi from '../../services/orderApi';
import Modal from '../../components/common/Modal';
import PriorityBadge from '../../components/common/PriorityBadge';
import MapContainer from '../../components/common/MapContainer';

export default function CustomerCreateOrder() {
  const { user } = useAuth();
  const { success, error } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    quantity: '',
    address: '',
    purpose: 'Residential Complex',
    priority: 'normal',
    date: '',
    time: '',
    notes: '',
  });

  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [evaluationResult, setEvaluationResult] = useState(null);
  const [pinnedCoords, setPinnedCoords] = useState(null);
  const [resolvedPlaceName, setResolvedPlaceName] = useState('');
  const [showMapPicker, setShowMapPicker] = useState(true);
  const [geocoding, setGeocoding] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const skipAutoGeocodeRef = useRef(false);

  // Auto-suggest and auto-pin location as the user types their delivery address
  useEffect(() => {
    const query = form.address.trim();
    if (query.length < 3 || skipAutoGeocodeRef.current) {
      return undefined;
    }

    let cancelled = false;
    const suggestTimer = setTimeout(async () => {
      try {
        const res = await orderApi.suggestLocations(query, 5);
        if (!cancelled && Array.isArray(res?.data?.suggestions)) {
          setSuggestions(res.data.suggestions);
          setShowSuggestions(res.data.suggestions.length > 0);
        }
      } catch {
        // Non-blocking suggestion lookup
      }
    }, 450);

    const geocodeTimer = setTimeout(async () => {
      setGeocoding(true);
      try {
        const res = await orderApi.geocode(query);
        if (!cancelled && res?.data?.lat && res?.data?.lon) {
          setPinnedCoords({ lat: res.data.lat, lng: res.data.lon });
          setResolvedPlaceName(res.data.display_name || `${res.data.area}, ${res.data.city}`);
        }
      } catch {
        // User can still click or drag the map pin manually
      } finally {
        if (!cancelled) setGeocoding(false);
      }
    }, 700);

    return () => {
      cancelled = true;
      clearTimeout(suggestTimer);
      clearTimeout(geocodeTimer);
    };
  }, [form.address]);

  const handleSelectSuggestion = (item) => {
    skipAutoGeocodeRef.current = true;
    const chosenLabel = item.display_name || `${item.area}, ${item.city}`;
    setForm(prev => ({ ...prev, address: chosenLabel }));
    if (errors.address) setErrors(prev => ({ ...prev, address: undefined }));
    setPinnedCoords({ lat: item.lat, lng: item.lon });
    setResolvedPlaceName(chosenLabel);
    setShowMapPicker(true);
    setShowSuggestions(false);
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      error('Browser GPS location is unavailable; click the map to drop your exact pin.');
      return;
    }
    setGeocoding(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        skipAutoGeocodeRef.current = true;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setPinnedCoords({ lat, lng });
        setResolvedPlaceName('Current Device GPS Pin');
        setShowMapPicker(true);
        setShowSuggestions(false);
        setGeocoding(false);
        success(`Pinned your GPS coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
      },
      () => {
        setGeocoding(false);
        error('Could not read GPS from browser. Type your landmark or click on the map to pin.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleGeocodeAddress = async () => {
    if (!form.address.trim()) {
      error('Enter an address first to locate on map');
      return;
    }
    setGeocoding(true);
    try {
      const res = await orderApi.geocode(form.address.trim());
      if (res?.data?.lat && res?.data?.lon) {
        setPinnedCoords({ lat: res.data.lat, lng: res.data.lon });
        setResolvedPlaceName(res.data.display_name || `${res.data.area}, ${res.data.city}`);
        setShowMapPicker(true);
        setShowSuggestions(false);
        success(`Located: ${res.data.display_name || res.data.area} (${res.data.lat.toFixed(4)}, ${res.data.lon.toFixed(4)})`);
      }
    } catch {
      error('Could not geocode address right now; you can click directly on the map.');
      setShowMapPicker(true);
    } finally {
      setGeocoding(false);
    }
  };

  const validate = () => {
    const e = {};
    if (!form.quantity || form.quantity < 1000) e.quantity = 'Minimum 1,000 liters';
    if (form.quantity > 25000) e.quantity = 'Maximum 25,000 liters';
    if (!form.address.trim()) e.address = 'Delivery address is required';
    if (!form.date) e.date = 'Preferred date is required';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      error('Please fix the highlighted errors before submitting');
      return;
    }

    setSubmitting(true);

    // Multi-factor AI Emergency Classification
    const classification = classifyOrderEmergency({
      purpose: form.purpose,
      address: form.address,
      notes: form.notes,
      requestedPriority: form.priority,
    });

    let assignedOrderId = `ORD-2026-${String(mockOrders.length + 1).padStart(3, '0')}`;
    let isDbPersisted = false;

    let automationInfo = null;
    // Send order to backend API for permanent database storage
    try {
      const payload = {
        quantity_litres: Number(form.quantity),
        address: form.address,
        purpose: form.purpose,
        priority: form.priority,
        requested_datetime: new Date(`${form.date}T${form.time || '10:00'}:00`).toISOString(),
        special_notes: form.notes || '',
        ...(pinnedCoords ? { latitude: pinnedCoords.lat, longitude: pinnedCoords.lng } : {}),
      };
      const res = await orderApi.create(payload);
      if (res?.data?.id) {
        assignedOrderId = `ORD-2026-${String(res.data.id).padStart(3, '0')}`;
        isDbPersisted = true;
        automationInfo = res.data.automation_info || {
          zone: res.data.zone,
          operator_name: res.data.operator_name,
          order_status: res.data.status,
          driver_name: res.data.tracking_info?.driver_name,
          tanker_vehicle: res.data.tracking_info?.tanker_vehicle,
          estimated_travel_min: res.data.tracking_info?.estimated_travel_min,
          dispatched: Boolean(res.data.tracking_info?.driver_name || res.data.status === 'allocated'),
        };
      }
    } catch (apiErr) {
      console.warn('[Order] Backend API offline or error; saved locally:', apiErr);
    }

    const newOrder = {
      id: assignedOrderId,
      customerId: user?.id || 2,
      customerName: user?.name || 'Customer',
      quantity: Number(form.quantity),
      location: {
        lat: pinnedCoords?.lat ?? 12.9716,
        lng: pinnedCoords?.lng ?? 77.5946,
        address: form.address,
      },
      purpose: form.purpose,
      requestDate: new Date(`${form.date}T${form.time || '10:00'}:00`).toISOString(),
      deliveryDate: null,
      priority: classification.priority,
      isEmergency: classification.isEmergency,
      emergencyReason: classification.reasonSummary,
      status: automationInfo?.order_status || 'pending',
      notes: form.notes ? `${form.notes}\n${classification.reasonSummary}` : classification.reasonSummary,
      tankerId: automationInfo?.tanker_vehicle || null,
      driverName: automationInfo?.driver_name || null,
      estimatedETA: automationInfo?.estimated_travel_min ? `${automationInfo.estimated_travel_min} min` : null,
    };

    // Prepend to local orders
    mockOrders.unshift(newOrder);

    setSubmitting(false);
    setEvaluationResult({
      orderId: assignedOrderId,
      classification,
      isDbPersisted,
      automationInfo,
    });

    if (automationInfo?.dispatched) {
      success(`Order auto-routed to ${automationInfo.zone || 'Hub'} & assigned to ${automationInfo.driver_name} (${automationInfo.tanker_vehicle})!`);
    } else if (classification.isEmergency) {
      success('Emergency Order verified & queued in Regional Hub for priority auto-dispatch!');
    } else {
      success('Order placed & automatically routed to its matching Regional Hub!');
    }
  };

  const update = (field, value) => setForm(f => ({ ...f, [field]: value }));

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Create Water Order</h1>
        <p className="text-sm text-gray-500">Submit your water delivery request with delivery and situational details</p>
      </div>

      <form onSubmit={handleSubmit} className="card">
        <div className="card-body space-y-5">
          {/* Quantity */}
          <div>
            <label className="form-label flex items-center gap-1.5">
              <Droplets size={14} className="text-navy-500" /> Water Quantity (Liters) *
            </label>
            <input
              type="number"
              className={`form-input ${errors.quantity ? 'border-red-400 focus:ring-red-300' : ''}`}
              value={form.quantity}
              onChange={e => update('quantity', e.target.value)}
              placeholder="e.g., 10000"
            />
            {errors.quantity && <p className="text-xs text-red-500 mt-1">{errors.quantity}</p>}
            <p className="text-[10px] text-gray-400 mt-1">Min: 1,000 L · Max: 25,000 L</p>
          </div>

          {/* Address + Exact OpenStreetMap Pin Picker */}
          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label className="form-label flex items-center gap-1.5 mb-0">
                <MapPin size={14} className="text-navy-500" /> Delivery Address &amp; Exact Map Pin *
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleUseCurrentGps}
                  disabled={geocoding}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                >
                  <Compass size={12} /> Use My GPS
                </button>
                <button
                  type="button"
                  onClick={handleGeocodeAddress}
                  disabled={geocoding}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-700 hover:text-navy-900 underline cursor-pointer"
                >
                  <Search size={12} /> {geocoding ? 'Pinning...' : 'Pin Address'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowMapPicker(v => !v)}
                  className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 underline cursor-pointer"
                >
                  {showMapPicker ? 'Hide Map' : 'Show Map'}
                </button>
              </div>
            </div>
            <textarea
              className={`form-textarea ${errors.address ? 'border-red-400 focus:ring-red-300' : ''}`}
              rows={2}
              value={form.address}
              onChange={e => {
                skipAutoGeocodeRef.current = false;
                if (e.target.value.trim().length < 3) {
                  setSuggestions([]);
                  setShowSuggestions(false);
                }
                update('address', e.target.value);
              }}
              onFocus={() => {
                if (suggestions.length > 0) setShowSuggestions(true);
              }}
              placeholder="Type your building, street, landmark, or area (e.g. VBHC Vaibhava, Electronic City) — pin updates automatically..."
            />
            {errors.address && <p className="text-xs text-red-500 mt-1">{errors.address}</p>}

            {/* Live Address Autocomplete Suggestions */}
            {showSuggestions && suggestions.length > 0 && (
              <div className="mt-1 rounded-lg border border-gray-200 bg-white shadow-lg overflow-hidden z-20 relative">
                <div className="flex items-center justify-between px-3 py-1.5 bg-gray-50 border-b border-gray-100">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    Suggested Exact Locations (Click to Pin)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSuggestions(false)}
                    className="text-gray-400 hover:text-gray-600"
                    title="Close suggestions"
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="divide-y divide-gray-100 max-h-48 overflow-y-auto">
                  {suggestions.map((s, idx) => (
                    <button
                      key={`${s.lat}-${s.lon}-${idx}`}
                      type="button"
                      onClick={() => handleSelectSuggestion(s)}
                      className="w-full text-left px-3 py-2 hover:bg-blue-50/70 transition-colors flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-gray-900 truncate">{s.display_name}</p>
                        <p className="text-[10px] text-gray-500">
                          {s.area}{s.city ? `, ${s.city}` : ''} · {s.lat.toFixed(5)}, {s.lon.toFixed(5)}
                        </p>
                      </div>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold shrink-0">
                        Pin
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {pinnedCoords ? (
              <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                <p className="text-[11px] text-emerald-800 truncate">
                  <span className="font-semibold">Pinned Delivery Point:</span> {resolvedPlaceName || form.address}
                </p>
                <span className="text-[11px] font-mono font-semibold text-emerald-900 shrink-0">
                  {pinnedCoords.lat.toFixed(5)}, {pinnedCoords.lng.toFixed(5)}
                </span>
              </div>
            ) : (
              <p className="text-[11px] text-gray-500 mt-1">
                Start typing your address or click directly on the map below to drop your exact delivery pin.
              </p>
            )}

            {showMapPicker && (
              <div className="mt-2 space-y-1">
                <MapContainer
                  height="260px"
                  center={[12.9716, 77.5946]}
                  zoom={pinnedCoords ? 16 : 11}
                  markers={pinnedCoords ? [{
                    lat: pinnedCoords.lat,
                    lng: pinnedCoords.lng,
                    type: 'customer',
                    label: 'Your Delivery Pin',
                    title: 'Exact Delivery Location',
                    subtitle: resolvedPlaceName || form.address,
                    draggable: true,
                    openPopup: true,
                    onDragEnd: ({ lat, lng }) => {
                      setPinnedCoords({ lat, lng });
                      setResolvedPlaceName('Adjusted Delivery Pin');
                    },
                  }] : []}
                  onMapClick={({ lat, lng }) => {
                    const cleanLat = Number(lat.toFixed(6));
                    const cleanLng = Number(lng.toFixed(6));
                    setPinnedCoords({ lat: cleanLat, lng: cleanLng });
                    setResolvedPlaceName('Pinned Directly on Map');
                  }}
                />
                <p className="text-[10px] text-gray-500">
                  Tip: Drag the green pin or click anywhere on the OpenStreetMap map to fine-tune the exact tanker drop-off spot.
                </p>
              </div>
            )}
          </div>

          {/* Purpose + Requested Priority */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Purpose / Facility Type</label>
              <select className="form-select" value={form.purpose} onChange={e => update('purpose', e.target.value)}>
                <option>Residential Complex</option>
                <option>Hospital</option>
                <option>Medical Clinic / Healthcare</option>
                <option>School / Educational</option>
                <option>Fire Station / Fire Service</option>
                <option>Construction Site</option>
                <option>Industrial Plant</option>
                <option>Wedding/Event</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className="form-label">Requested Priority</label>
              <select className="form-select" value={form.priority} onChange={e => update('priority', e.target.value)}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </div>
          </div>

          {/* Date + Time */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label flex items-center gap-1.5">
                <Calendar size={14} className="text-navy-500" /> Preferred Date *
              </label>
              <input
                type="date"
                className={`form-input ${errors.date ? 'border-red-400' : ''}`}
                value={form.date}
                onChange={e => update('date', e.target.value)}
              />
              {errors.date && <p className="text-xs text-red-500 mt-1">{errors.date}</p>}
            </div>
            <div>
              <label className="form-label flex items-center gap-1.5">
                <Clock size={14} className="text-navy-500" /> Preferred Time
              </label>
              <input
                type="time"
                className="form-input"
                value={form.time}
                onChange={e => update('time', e.target.value)}
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="form-label">Special Instructions &amp; Situational Notes</label>
            <textarea
              className="form-textarea"
              rows={3}
              value={form.notes}
              onChange={e => update('notes', e.target.value)}
              placeholder="Specify special circumstances (e.g. ICU unit requirement, zero drinking water left, gate code, contact person)..."
            />
          </div>

          {/* Automated Emergency Classification Note (Replaces manual checkbox) */}
          <div className="p-3.5 bg-blue-50/80 border border-blue-200/90 rounded-xl flex items-start gap-3 text-xs text-blue-900">
            <ShieldCheck size={18} className="text-blue-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-blue-950">AI Automated Emergency Evaluation</p>
              <p className="text-blue-800 leading-relaxed">
                Emergency priority is determined objectively by the allocation engine based on facility type (e.g., Hospitals, Healthcare), acute scarcity zones, and situational details in your request. Manual emergency marking is disabled to guarantee fair dispatch.
              </p>
            </div>
          </div>
        </div>

        {/* Submit Buttons */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-xl flex items-center justify-between">
          <button type="button" onClick={() => navigate('/customer')} className="btn btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn btn-primary">
            <Send size={16} /> {submitting ? 'Submitting...' : 'Place Order'}
          </button>
        </div>
      </form>

      {/* Post-Submission AI Evaluation Confirmation Modal */}
      <Modal
        isOpen={!!evaluationResult}
        onClose={() => navigate('/customer/orders')}
        title="Order Placed - AI Evaluation Report"
        size="md"
      >
        {evaluationResult && (
          <div className="space-y-4">
            {/* Classification Header Banner */}
            {evaluationResult.classification.isEmergency ? (
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3">
                <AlertOctagon size={24} className="text-red-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-red-900">Emergency Order Verified</h4>
                  <p className="text-xs text-red-700 mt-1 leading-relaxed">
                    Our AI allocation engine has verified that your order qualifies for <strong>Immediate Emergency Dispatch</strong>.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
                <CheckCircle2 size={24} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-emerald-900">Standard Order Verified</h4>
                  <p className="text-xs text-emerald-700 mt-1 leading-relaxed">
                    Your order has been registered in the regular allocation queue.
                  </p>
                </div>
              </div>
            )}

            {/* Evaluation Details */}
            <div className="card p-3.5 space-y-2.5 bg-gray-50 border border-gray-200">
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-500">Order ID</span>
                <span className="font-mono font-bold text-gray-800">{evaluationResult.orderId}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-500">Assigned Priority</span>
                <PriorityBadge priority={evaluationResult.classification.priority} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-500">Emergency Status</span>
                <span className={`font-semibold ${evaluationResult.classification.isEmergency ? 'text-red-600' : 'text-gray-600'}`}>
                  {evaluationResult.classification.isEmergency ? '⚠ Emergency Dispatch Active' : 'Standard Routine'}
                </span>
              </div>
              {evaluationResult.automationInfo && (
                <div className="pt-2 border-t border-gray-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500">Auto-Matched Hub</span>
                    <span className="font-semibold text-purple-700">
                      {evaluationResult.automationInfo.zone || 'Regional Hub'}
                      {evaluationResult.automationInfo.operator_name ? ` (${evaluationResult.automationInfo.operator_name})` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-500">Automated Fleet Dispatch</span>
                    {evaluationResult.automationInfo.dispatched ? (
                      <span className="font-semibold text-emerald-700">
                        {evaluationResult.automationInfo.driver_name} · {evaluationResult.automationInfo.tanker_vehicle}
                        {evaluationResult.automationInfo.estimated_travel_min ? ` (~${evaluationResult.automationInfo.estimated_travel_min} min)` : ''}
                      </span>
                    ) : (
                      <span className="font-semibold text-amber-700">Confirmed in Hub Queue (Auto-assigns next free driver)</span>
                    )}
                  </div>
                </div>
              )}
              <div className="pt-2 border-t border-gray-200">
                <span className="text-[11px] font-semibold text-gray-600 block mb-1">AI Classification Reasons:</span>
                {evaluationResult.classification.reasons.length > 0 ? (
                  <ul className="list-disc list-inside text-xs text-gray-700 space-y-1">
                    {evaluationResult.classification.reasons.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-gray-600">Standard residential / routine commercial delivery profile.</p>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => navigate('/customer/orders')}
                className="btn btn-primary w-full flex items-center justify-center gap-1.5"
              >
                Go to My Orders &amp; Track <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
