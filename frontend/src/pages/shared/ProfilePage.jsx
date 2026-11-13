import { useState, useEffect } from 'react';
import {
  Save, User, Mail, Phone, MapPin, Compass,
  Truck, Award, ShieldCheck, CheckCircle2, RefreshCw
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import authApi from '../../services/authApi';
import driverApi from '../../services/driverApi';

const BANGALORE_ZONES = [
  { value: 'Chandapura', label: 'Chandapura (Anekal, Suryacity, VBHC Vaibhava)' },
  { value: 'Electronic City', label: 'Electronic City (Phase 1, Phase 2, Doddathoguru)' },
  { value: 'Whitefield', label: 'Whitefield (ITPL, Kadugodi, Hope Farm)' },
  { value: 'Koramangala', label: 'Koramangala (Sony World, ST Bed, Ejipura)' },
  { value: 'HSR Layout', label: 'HSR Layout (Sectors 1-7, Agara, Silk Board)' },
  { value: 'Sarjapur Road', label: 'Sarjapur Road (Bellandur, Carmelaram, Kasavanahalli)' },
  { value: 'BTM Layout', label: 'BTM Layout (Tavarekere, Madiwala)' },
  { value: 'Marathahalli', label: 'Marathahalli (Munnekollal, Spice Garden)' },
  { value: 'Jayanagar / JP Nagar', label: 'Jayanagar / JP Nagar (Banashankari, South)' },
  { value: 'Hebbal / Yelahanka', label: 'Hebbal / Yelahanka (Manyata Tech Park, North)' },
];

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const { success, error: showError } = useToast();

  const [saving, setSaving] = useState(false);
  const [driverInfo, setDriverInfo] = useState(null);

  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: user?.address || '',
    zone: user?.zone || 'Chandapura',
  });

  useEffect(() => {
    if (user) {
      setForm(prev => ({
        ...prev,
        name: user.name || '',
        email: user.email || '',
        phone: user.phone || '',
        zone: user.zone || prev.zone || 'Chandapura',
      }));
    }

    if (user?.role === 'driver') {
      driverApi.getMe()
        .then(res => {
          if (res?.data) {
            setDriverInfo(res.data);
            if (res.data.zone) {
              setForm(prev => ({ ...prev, zone: res.data.zone }));
            }
          }
        })
        .catch(err => console.warn('[ProfilePage] Could not load driver details:', err));
    }
  }, [user]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        zone: (user?.role === 'driver' || user?.role === 'operator') ? form.zone : undefined,
        address: user?.role === 'customer' ? form.address.trim() || null : undefined,
      };

      const res = await authApi.updateProfile(payload);
      const updatedData = { ...res.data, zone: form.zone };
      updateUser(updatedData);

      if (user?.role === 'driver') {
        success(`Work area updated to ${form.zone}! Your deliveries will now be dispatched by the ${form.zone} Hub Operator.`);
      } else {
        success('Profile updated successfully!');
      }
    } catch (err) {
      console.error('[ProfilePage] Update failed:', err);
      showError(err.response?.data?.detail || err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">My Profile</h1>
        <p className="text-sm text-gray-500">Manage your personal credentials, contact info, and operating location</p>
      </div>

      {/* Profile Header Card */}
      <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm flex flex-col sm:flex-row items-center gap-5">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-700 text-white font-bold text-2xl flex items-center justify-center shadow-md">
          {user?.name?.charAt(0) || 'U'}
        </div>
        <div className="text-center sm:text-left flex-1 min-w-0">
          <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-gray-900">{user?.name}</h2>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-purple-50 text-purple-700 border border-purple-200">
              {user?.role}
            </span>
            {(form.zone || user?.zone) && (user?.role === 'driver' || user?.role === 'operator') && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                <Compass size={12} /> {form.zone || user?.zone}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-1 font-mono">{user?.email}</p>
        </div>
      </div>

      {/* ── DRIVER WORK AREA ZONE SELECTOR ── */}
      {user?.role === 'driver' && (
        <div className="bg-gradient-to-br from-purple-50/90 via-indigo-50/70 to-blue-50/50 rounded-2xl p-5 border border-purple-200 shadow-sm space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-purple-600 text-white rounded-xl shadow-sm mt-0.5">
              <Compass size={22} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-purple-950 flex items-center gap-1.5">
                Bangalore Operating Work Area (Jurisdiction)
              </h3>
              <p className="text-xs text-purple-800/90 mt-0.5 leading-relaxed">
                Choose the Bangalore geographical zone where you want to operate. The regional Operator managing this hub will automatically assign incoming delivery orders to your vehicle.
              </p>
            </div>
          </div>

          <div className="bg-white p-3.5 rounded-xl border border-purple-200/80 shadow-inner space-y-2">
            <label className="text-xs font-bold text-gray-900 block">
              Active Operating Zone *
            </label>
            <select
              className="form-select w-full border border-purple-300 rounded-lg p-2.5 text-xs bg-white font-semibold text-gray-900 focus:ring-purple-400 focus:border-purple-400"
              value={form.zone}
              onChange={e => setForm(f => ({ ...f, zone: e.target.value }))}
            >
              {BANGALORE_ZONES.map(z => (
                <option key={z.value} value={z.value}>
                  📍 {z.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-gray-500 flex items-center gap-1 pt-1">
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
              <span>Current assignment: <strong>{form.zone} Regional Hub</strong></span>
            </p>
          </div>

          {/* Driver Stats Snapshot */}
          {driverInfo && (
            <div className="grid grid-cols-3 gap-2 pt-2 text-center text-xs">
              <div className="bg-white/80 p-2.5 rounded-xl border border-purple-100">
                <p className="text-[10px] text-gray-400 font-bold uppercase">Commercial License</p>
                <p className="font-mono font-bold text-gray-900 mt-0.5 text-[11px] truncate">{driverInfo.license_number}</p>
              </div>
              <div className="bg-white/80 p-2.5 rounded-xl border border-purple-100">
                <p className="text-[10px] text-gray-400 font-bold uppercase">Experience</p>
                <p className="font-bold text-gray-900 mt-0.5 text-[11px]">{driverInfo.experience_years} Years</p>
              </div>
              <div className="bg-white/80 p-2.5 rounded-xl border border-purple-100">
                <p className="text-[10px] text-gray-400 font-bold uppercase">Total Deliveries</p>
                <p className="font-bold text-blue-600 mt-0.5 text-[11px]">{driverInfo.total_deliveries || 0} Runs</p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Account Details Form */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-900">Personal &amp; Contact Details</h3>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div>
            <label className="form-label flex items-center gap-1.5 font-bold text-gray-800">
              <User size={14} className="text-gray-500" /> Full Name
            </label>
            <input
              className="form-input text-xs"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              required
            />
          </div>

          <div>
            <label className="form-label flex items-center gap-1.5 font-bold text-gray-800">
              <Mail size={14} className="text-gray-500" /> Email Address
            </label>
            <input
              className="form-input text-xs bg-gray-50 cursor-not-allowed text-gray-500"
              type="email"
              value={form.email}
              disabled
              title="Email address cannot be changed directly"
            />
            <p className="text-[10px] text-gray-400 mt-1">Unique login identity on file</p>
          </div>

          <div>
            <label className="form-label flex items-center gap-1.5 font-bold text-gray-800">
              <Phone size={14} className="text-gray-500" /> Phone Number
            </label>
            <input
              className="form-input text-xs"
              value={form.phone}
              onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
              placeholder="e.g. 9876543210"
            />
          </div>

          {/* Customer delivery address */}
          {user?.role === 'customer' && (
            <div>
              <label className="form-label flex items-center gap-1.5 font-bold text-gray-800">
                <MapPin size={14} className="text-gray-500" /> Default Delivery Address
              </label>
              <textarea
                className="form-textarea text-xs"
                rows={2}
                value={form.address}
                onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                placeholder="Enter default street address in Bangalore"
              />
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
          <p className="text-[11px] text-gray-500">
            {user?.role === 'driver' ? 'Zone changes take effect immediately on your hub dispatch queue.' : 'Changes will be saved to your profile.'}
          </p>
          <button
            type="submit"
            disabled={saving}
            className="btn btn-primary text-xs px-5 py-2 flex items-center gap-1.5 cursor-pointer bg-purple-600 hover:bg-purple-700 shadow-sm"
          >
            {saving ? (
              <>
                <RefreshCw size={14} className="animate-spin" /> Saving...
              </>
            ) : (
              <>
                <Save size={14} /> Save Profile Changes
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
