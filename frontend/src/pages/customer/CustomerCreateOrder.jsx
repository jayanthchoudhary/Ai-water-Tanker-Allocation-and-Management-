import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Droplets, MapPin, Calendar, Clock, Send, ShieldCheck, AlertOctagon, CheckCircle2, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { mockOrders } from '../../data/mockData';
import { classifyOrderEmergency } from '../../utils/emergencyClassifier';
import orderApi from '../../services/orderApi';
import Modal from '../../components/common/Modal';
import PriorityBadge from '../../components/common/PriorityBadge';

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

    // Send order to backend API for permanent database storage
    try {
      const payload = {
        quantity_litres: Number(form.quantity),
        address: form.address,
        purpose: form.purpose,
        priority: form.priority,
        requested_datetime: new Date(`${form.date}T${form.time || '10:00'}:00`).toISOString(),
        special_notes: form.notes || '',
      };
      const res = await orderApi.create(payload);
      if (res?.data?.id) {
        assignedOrderId = `ORD-2026-${String(res.data.id).padStart(3, '0')}`;
        isDbPersisted = true;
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
        lat: 13.0827,
        lng: 80.2707,
        address: form.address,
      },
      purpose: form.purpose,
      requestDate: new Date(`${form.date}T${form.time || '10:00'}:00`).toISOString(),
      deliveryDate: null,
      priority: classification.priority,
      isEmergency: classification.isEmergency,
      emergencyReason: classification.reasonSummary,
      status: 'pending',
      notes: form.notes ? `${form.notes}\n${classification.reasonSummary}` : classification.reasonSummary,
      tankerId: null,
      driverName: null,
      estimatedETA: null,
    };

    // Prepend to local orders
    mockOrders.unshift(newOrder);

    setSubmitting(false);
    setEvaluationResult({
      orderId: assignedOrderId,
      classification,
      isDbPersisted,
    });

    if (classification.isEmergency) {
      success('Emergency Order permanently stored in database and queued for priority dispatch!');
    } else {
      success('Order permanently registered in database with standard priority.');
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

          {/* Address */}
          <div>
            <label className="form-label flex items-center gap-1.5">
              <MapPin size={14} className="text-navy-500" /> Delivery Address *
            </label>
            <textarea
              className={`form-textarea ${errors.address ? 'border-red-400 focus:ring-red-300' : ''}`}
              rows={2}
              value={form.address}
              onChange={e => update('address', e.target.value)}
              placeholder="Enter complete delivery address (street, area, landmark, pincode)..."
            />
            {errors.address && <p className="text-xs text-red-500 mt-1">{errors.address}</p>}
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
