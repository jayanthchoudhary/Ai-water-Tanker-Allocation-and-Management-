import { useState } from 'react';
import { Save, Bell, Shield, Globe, Database } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

export default function AdminSettings() {
  const { success } = useToast();
  const [settings, setSettings] = useState({
    siteName: 'AquaFlow - Water Tanker Management',
    contactEmail: 'admin@aquaflow.com',
    contactPhone: '+91 98765 43210',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    emergencyAutoAssign: true,
    notifyOnNewOrder: true,
    notifyOnEmergency: true,
    notifyOnDelivery: true,
    maxOrderQuantity: 25000,
    minOrderQuantity: 1000,
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '',
    mapsApiKey: '',
  });

  const handleSave = () => {
    success('Settings saved successfully!');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-500">Configure system preferences and integrations</p>
      </div>

      {/* General */}
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Globe size={16} className="text-navy-500" />
          <h3 className="text-sm font-semibold text-gray-800">General Settings</h3>
        </div>
        <div className="card-body space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className="form-label">Site Name</label><input className="form-input" value={settings.siteName} onChange={e => setSettings(s => ({ ...s, siteName: e.target.value }))} /></div>
            <div><label className="form-label">Contact Email</label><input className="form-input" value={settings.contactEmail} onChange={e => setSettings(s => ({ ...s, contactEmail: e.target.value }))} /></div>
            <div><label className="form-label">Contact Phone</label><input className="form-input" value={settings.contactPhone} onChange={e => setSettings(s => ({ ...s, contactPhone: e.target.value }))} /></div>
            <div><label className="form-label">Timezone</label>
              <select className="form-select" value={settings.timezone} onChange={e => setSettings(s => ({ ...s, timezone: e.target.value }))}>
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Notifications */}
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Bell size={16} className="text-navy-500" />
          <h3 className="text-sm font-semibold text-gray-800">Notification Preferences</h3>
        </div>
        <div className="card-body space-y-3">
          <Toggle label="Notify on new order" value={settings.notifyOnNewOrder} onChange={v => setSettings(s => ({ ...s, notifyOnNewOrder: v }))} />
          <Toggle label="Emergency order alerts" value={settings.notifyOnEmergency} onChange={v => setSettings(s => ({ ...s, notifyOnEmergency: v }))} />
          <Toggle label="Delivery completion notifications" value={settings.notifyOnDelivery} onChange={v => setSettings(s => ({ ...s, notifyOnDelivery: v }))} />
        </div>
      </div>

      {/* Operations */}
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Shield size={16} className="text-navy-500" />
          <h3 className="text-sm font-semibold text-gray-800">Operations</h3>
        </div>
        <div className="card-body space-y-4">
          <Toggle label="Auto-assign emergency orders" value={settings.emergencyAutoAssign} onChange={v => setSettings(s => ({ ...s, emergencyAutoAssign: v }))} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><label className="form-label">Min Order Quantity (L)</label><input type="number" className="form-input" value={settings.minOrderQuantity} onChange={e => setSettings(s => ({ ...s, minOrderQuantity: Number(e.target.value) }))} /></div>
            <div><label className="form-label">Max Order Quantity (L)</label><input type="number" className="form-input" value={settings.maxOrderQuantity} onChange={e => setSettings(s => ({ ...s, maxOrderQuantity: Number(e.target.value) }))} /></div>
          </div>
        </div>
      </div>

      {/* API Configuration */}
      <div className="card">
        <div className="card-header flex items-center gap-2">
          <Database size={16} className="text-navy-500" />
          <h3 className="text-sm font-semibold text-gray-800">API & Integration</h3>
        </div>
        <div className="card-body space-y-4">
          <div><label className="form-label">API Base URL</label><input className="form-input font-mono text-xs" value={settings.apiBaseUrl} onChange={e => setSettings(s => ({ ...s, apiBaseUrl: e.target.value }))} /></div>
          <div><label className="form-label">Google Maps API Key</label><input className="form-input font-mono text-xs" type="password" value={settings.mapsApiKey} onChange={e => setSettings(s => ({ ...s, mapsApiKey: e.target.value }))} placeholder="Enter API key..." /></div>
        </div>
      </div>

      <div className="flex justify-end">
        <button onClick={handleSave} className="btn btn-primary"><Save size={16} /> Save Settings</button>
      </div>
    </div>
  );
}

function Toggle({ label, value, onChange }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-sm text-gray-700">{label}</span>
      <button
        onClick={() => onChange(!value)}
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${value ? 'bg-navy-600' : 'bg-gray-300'}`}
      >
        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${value ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
      </button>
    </div>
  );
}
