import { useState } from 'react';
import { Save, User, Mail, Phone, MapPin } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const { success } = useToast();
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: user?.address || '',
  });

  const handleSave = (e) => {
    e.preventDefault();
    updateUser(form);
    success('Profile updated successfully!');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">My Profile</h1>
        <p className="text-sm text-gray-500">Manage your account information</p>
      </div>

      {/* Avatar + Info */}
      <div className="card p-6 flex items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-navy-100 flex items-center justify-center text-navy-700 font-bold text-2xl">
          {user?.name?.charAt(0)}
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">{user?.name}</h2>
          <p className="text-sm text-gray-500">{user?.email}</p>
          <p className="text-xs text-gray-400 capitalize mt-1">{user?.role} Account</p>
        </div>
      </div>

      <form onSubmit={handleSave} className="card">
        <div className="card-header">
          <h3 className="text-sm font-semibold text-gray-800">Account Details</h3>
        </div>
        <div className="card-body space-y-4">
          <div>
            <label className="form-label flex items-center gap-1.5"><User size={14} /> Full Name</label>
            <input className="form-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label className="form-label flex items-center gap-1.5"><Mail size={14} /> Email</label>
            <input className="form-input" type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
          </div>
          <div>
            <label className="form-label flex items-center gap-1.5"><Phone size={14} /> Phone</label>
            <input className="form-input" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
          </div>
          {user?.role === 'customer' && (
            <div>
              <label className="form-label flex items-center gap-1.5"><MapPin size={14} /> Default Address</label>
              <textarea className="form-textarea" rows={2} value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
            </div>
          )}
        </div>
        <div className="px-6 py-3 border-t border-gray-100 bg-gray-50 rounded-b-xl flex justify-end">
          <button type="submit" className="btn btn-primary"><Save size={16} /> Save Changes</button>
        </div>
      </form>
    </div>
  );
}
