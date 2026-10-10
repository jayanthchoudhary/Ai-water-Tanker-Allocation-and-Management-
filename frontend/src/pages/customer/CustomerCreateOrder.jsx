import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Droplets, MapPin, Calendar, Clock, AlertTriangle, Send } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export default function CustomerCreateOrder() {
  const { user } = useAuth();
  const { success, error } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ quantity: '', address: '', purpose: 'Residential Complex', priority: 'normal', date: '', time: '', notes: '', isEmergency: false });
  const [errors, setErrors] = useState({});

  const validate = () => {
    const e = {};
    if (!form.quantity || form.quantity < 1000) e.quantity = 'Minimum 1,000 liters';
    if (form.quantity > 25000) e.quantity = 'Maximum 25,000 liters';
    if (!form.address) e.address = 'Address is required';
    if (!form.date) e.date = 'Date is required';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) { error('Please fix the errors before submitting'); return; }
    success('Order placed successfully! You will receive updates on its status.');
    navigate('/customer/orders');
  };

  const update = (field, value) => setForm(f => ({ ...f, [field]: value }));

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Create Water Order</h1>
        <p className="text-sm text-gray-500">Fill in the details to request a water tanker delivery</p>
      </div>

      <form onSubmit={handleSubmit} className="card">
        <div className="card-body space-y-5">
          {/* Quantity */}
          <div>
            <label className="form-label flex items-center gap-1.5"><Droplets size={14} className="text-navy-500" /> Water Quantity (Liters) *</label>
            <input type="number" className={`form-input ${errors.quantity ? 'border-red-400 focus:ring-red-300' : ''}`} value={form.quantity} onChange={e => update('quantity', e.target.value)} placeholder="e.g., 10000" />
            {errors.quantity && <p className="text-xs text-red-500 mt-1">{errors.quantity}</p>}
            <p className="text-[10px] text-gray-400 mt-1">Min: 1,000 L · Max: 25,000 L</p>
          </div>

          {/* Address */}
          <div>
            <label className="form-label flex items-center gap-1.5"><MapPin size={14} className="text-navy-500" /> Delivery Address *</label>
            <textarea className={`form-textarea ${errors.address ? 'border-red-400 focus:ring-red-300' : ''}`} rows={2} value={form.address} onChange={e => update('address', e.target.value)} placeholder="Enter full delivery address..." />
            {errors.address && <p className="text-xs text-red-500 mt-1">{errors.address}</p>}
          </div>

          {/* Purpose + Priority */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label">Purpose</label>
              <select className="form-select" value={form.purpose} onChange={e => update('purpose', e.target.value)}>
                <option>Residential Complex</option>
                <option>Construction Site</option>
                <option>Hospital</option>
                <option>School</option>
                <option>Industrial Plant</option>
                <option>Wedding/Event</option>
                <option>Other</option>
              </select>
            </div>
            <div>
              <label className="form-label">Priority</label>
              <select className="form-select" value={form.priority} onChange={e => update('priority', e.target.value)}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="emergency">Emergency</option>
              </select>
            </div>
          </div>

          {/* Date + Time */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="form-label flex items-center gap-1.5"><Calendar size={14} className="text-navy-500" /> Preferred Date *</label>
              <input type="date" className={`form-input ${errors.date ? 'border-red-400' : ''}`} value={form.date} onChange={e => update('date', e.target.value)} />
              {errors.date && <p className="text-xs text-red-500 mt-1">{errors.date}</p>}
            </div>
            <div>
              <label className="form-label flex items-center gap-1.5"><Clock size={14} className="text-navy-500" /> Preferred Time</label>
              <input type="time" className="form-input" value={form.time} onChange={e => update('time', e.target.value)} />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="form-label">Special Instructions</label>
            <textarea className="form-textarea" rows={3} value={form.notes} onChange={e => update('notes', e.target.value)} placeholder="Gate code, contact person, special access instructions..." />
          </div>

          {/* Emergency */}
          <div className={`p-3 rounded-lg border ${form.isEmergency ? 'bg-red-50 border-red-200' : 'bg-gray-50 border-gray-200'}`}>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="rounded border-gray-300" checked={form.isEmergency} onChange={e => update('isEmergency', e.target.checked)} />
              <AlertTriangle size={16} className={form.isEmergency ? 'text-red-500' : 'text-gray-400'} />
              <span className={`text-sm font-medium ${form.isEmergency ? 'text-red-700' : 'text-gray-700'}`}>Mark as Emergency Order</span>
            </label>
            {form.isEmergency && <p className="text-xs text-red-600 mt-2 ml-7">Emergency orders are prioritized for immediate dispatch.</p>}
          </div>
        </div>

        {/* Submit */}
        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-xl flex items-center justify-between">
          <button type="button" onClick={() => navigate('/customer')} className="btn btn-secondary">Cancel</button>
          <button type="submit" className="btn btn-primary"><Send size={16} /> Place Order</button>
        </div>
      </form>
    </div>
  );
}
