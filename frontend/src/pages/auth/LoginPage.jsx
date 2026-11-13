import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { Droplets, LogIn, UserPlus, User, Truck, Shield, Eye, EyeOff, Lock, KeyRound, MapPin, Award, Compass, Building2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export default function LoginPage() {
  const { login, register, isAuthenticated, user } = useAuth();
  const { success, error: showError } = useToast();
  const navigate = useNavigate();

  // Mode: 'signin' | 'signup'
  const [mode, setMode] = useState('signin');

  // Sign In Form State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('admin');

  // Sign Up Form State
  const [signupForm, setSignupForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'customer',
    admin_secret_key: '',
    license_number: '',
    experience_years: 2,
    address: '',
    zone: 'Chandapura',
    hub_address: '',
    operating_radius_km: 15,
  });

  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showAdminSecret, setShowAdminSecret] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={`/${user?.role}`} replace />;
  }

  // Handle Sign In Submission
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const loggedUser = await login(email, password, role);
      success(`Welcome back, ${loggedUser.name}!`);
      navigate(`/${loggedUser.role}`);
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  // Handle Sign Up Submission
  const handleSignupSubmit = async (e) => {
    e.preventDefault();

    // Validation
    if (signupForm.role === 'admin' && !signupForm.admin_secret_key.trim()) {
      showError('Admin Secret Key is mandatory to register an Administrator account.');
      return;
    }
    if (signupForm.role === 'driver' && !signupForm.license_number.trim()) {
      showError('Commercial driver license number is required.');
      return;
    }
    if (signupForm.role === 'driver' && !signupForm.zone?.trim()) {
      showError('Please select the Bangalore operating zone you want to work for.');
      return;
    }
    if (signupForm.role === 'operator' && !signupForm.zone.trim()) {
      showError('Please select a regional Bangalore operating zone for this operator.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: signupForm.name.trim(),
        email: signupForm.email.trim(),
        password: signupForm.password,
        role: signupForm.role,
        phone: signupForm.phone.trim() || null,
        admin_secret_key: signupForm.role === 'admin' ? signupForm.admin_secret_key.trim() : null,
        license_number: signupForm.role === 'driver' ? signupForm.license_number.trim().toUpperCase() : null,
        experience_years: signupForm.role === 'driver' ? Number(signupForm.experience_years) || 1 : null,
        address: signupForm.role === 'customer' ? signupForm.address.trim() || null : null,
        zone: (signupForm.role === 'operator' || signupForm.role === 'driver') ? signupForm.zone.trim() : null,
        hub_address: signupForm.role === 'operator' ? (signupForm.hub_address.trim() || `${signupForm.zone} Hub Depot`) : null,
        operating_radius_km: signupForm.role === 'operator' ? Number(signupForm.operating_radius_km) || 15 : null,
      };

      const newUser = await register(payload);
      success(`Account created successfully! Welcome, ${newUser.name}.`);
      navigate(`/${newUser.role}`);
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Registration failed. Please check your inputs.');
    } finally {
      setLoading(false);
    }
  };

  const updateSignup = (field, val) => setSignupForm(prev => ({ ...prev, [field]: val }));

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 p-4 py-8">
      <div className="w-full max-w-md">
        {/* Brand */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center p-3 bg-white/10 rounded-2xl mb-3 shadow-inner">
            <Droplets size={36} className="text-blue-300" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">AI WaterTanker</h1>
          <p className="text-sm text-navy-300 mt-0.5">Water Allocation &amp; Fleet Management Platform</p>
        </div>

        {/* Auth Container Card */}
        <div className="bg-white rounded-2xl shadow-2xl p-6 border border-gray-100">
          {/* Navigation Mode Tabs: Sign In / Create Account */}
          <div className="flex bg-gray-100 p-1 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'signin' ? 'bg-white text-navy-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              <LogIn size={15} /> Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'signup' ? 'bg-white text-navy-900 shadow-sm' : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              <UserPlus size={15} /> Create Account
            </button>
          </div>

          {/* ─────────────────── SIGN IN FORM ─────────────────── */}
          {mode === 'signin' && (
            <div>
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900">Sign In</h2>
                <p className="text-xs text-gray-500 mt-0.5">Enter your account credentials to access your portal</p>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                <div>
                  <label className="form-label">Email Address</label>
                  <input
                    type="email"
                    className="form-input"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="name@watertanker.com"
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="form-input pr-10"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Enter password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="form-label">Account Role</label>
                  <div className="grid grid-cols-4 gap-1.5 mt-1">
                    {[
                      { id: 'admin',    label: 'Admin',    icon: Shield,  color: 'border-navy-600 bg-navy-50 text-navy-900' },
                      { id: 'operator', label: 'Operator', icon: Compass, color: 'border-purple-600 bg-purple-50 text-purple-900' },
                      { id: 'customer', label: 'Customer', icon: User,    color: 'border-blue-500 bg-blue-50 text-blue-900' },
                      { id: 'driver',   label: 'Driver',   icon: Truck,   color: 'border-emerald-500 bg-emerald-50 text-emerald-900' },
                    ].map(r => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRole(r.id)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-xl border text-[11px] font-medium cursor-pointer transition-all ${
                          role === r.id
                            ? `${r.color} ring-1 ring-offset-0 font-bold shadow-sm`
                            : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                        }`}
                      >
                        <r.icon size={15} />
                        <span>{r.label}</span>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-amber-600 mt-1.5 font-medium">
                    ⚠ Make sure this matches the role you registered with
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary w-full py-2.5 mt-2 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {loading ? 'Authenticating...' : <><LogIn size={16} /> Sign In</>}
                </button>
              </form>
            </div>
          )}

          {/* ─────────────────── SIGN UP FORM ─────────────────── */}
          {mode === 'signup' && (
            <div>
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-gray-900">Create New Account</h2>
                <p className="text-xs text-gray-500 mt-0.5">Register as a Customer, Driver, or Administrator</p>
              </div>

              <form onSubmit={handleSignupSubmit} className="space-y-3">
                {/* Name */}
                <div>
                  <label className="form-label">Full Name *</label>
                  <input
                    type="text"
                    className="form-input"
                    value={signupForm.name}
                    onChange={e => updateSignup('name', e.target.value)}
                    placeholder="Enter your full name"
                    required
                  />
                </div>

                {/* Email */}
                <div>
                  <label className="form-label">Email Address *</label>
                  <input
                    type="email"
                    className="form-input"
                    value={signupForm.email}
                    onChange={e => updateSignup('email', e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>

                {/* Password */}
                <div>
                  <label className="form-label">Password *</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      className="form-input pr-10"
                      value={signupForm.password}
                      onChange={e => updateSignup('password', e.target.value)}
                      placeholder="Create a secure password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Phone */}
                <div>
                  <label className="form-label">Phone Number (Optional)</label>
                  <input
                    type="tel"
                    className="form-input"
                    value={signupForm.phone}
                    onChange={e => updateSignup('phone', e.target.value)}
                    placeholder="e.g., 9876543210"
                  />
                </div>

                {/* Role Selector */}
                <div>
                  <label className="form-label">Register As *</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { id: 'customer', label: 'Customer', icon: User },
                      { id: 'driver',   label: 'Driver',   icon: Truck },
                      { id: 'operator', label: 'Operator', icon: Compass },
                      { id: 'admin',    label: 'Admin',    icon: Shield },
                    ].map(r => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => updateSignup('role', r.id)}
                        className={`flex flex-col items-center gap-1 p-2 rounded-xl border text-[11px] font-medium cursor-pointer transition-all ${
                          signupForm.role === r.id
                            ? 'border-navy-600 bg-navy-50/70 text-navy-900 font-bold ring-1 ring-navy-600'
                            : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                        }`}
                      >
                        <r.icon size={16} className={signupForm.role === r.id ? 'text-navy-700' : 'text-gray-400'} />
                        <span>{r.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* ── ROLE-SPECIFIC FIELDS ── */}

                {/* 1. OPERATOR: Regional Bangalore Hub & Zone */}
                {signupForm.role === 'operator' && (
                  <div className="p-3 bg-purple-50/80 rounded-xl border border-purple-200 space-y-2.5 mt-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-purple-900">
                      <Compass size={14} className="text-purple-700" />
                      <span>Bangalore Regional Hub Jurisdiction</span>
                    </div>
                    <p className="text-[11px] text-purple-800 leading-tight">
                      Operators manage water tankers &amp; dispatch drivers specifically for their assigned Bangalore zone.
                    </p>
                    <div>
                      <label className="text-[11px] font-medium text-purple-900 block mb-1">Bangalore Operating Zone *</label>
                      <select
                        className="form-select border-purple-300 focus:ring-purple-400 text-xs w-full rounded-lg bg-white p-2 border font-medium text-gray-800"
                        value={signupForm.zone}
                        onChange={e => updateSignup('zone', e.target.value)}
                        required
                      >
                        <option value="Chandapura">Chandapura (Anekal, Suryacity, VBHC Vaibhava)</option>
                        <option value="Electronic City">Electronic City (Phase 1, Phase 2, Doddathoguru)</option>
                        <option value="Whitefield">Whitefield (ITPL, Kadugodi, Hope Farm)</option>
                        <option value="Koramangala">Koramangala (Sony World, ST Bed, Ejipura)</option>
                        <option value="HSR Layout">HSR Layout (Sectors 1-7, Agara, Silk Board)</option>
                        <option value="Sarjapur Road">Sarjapur Road (Bellandur, Carmelaram, Kasavanahalli)</option>
                        <option value="BTM Layout">BTM Layout (Tavarekere, Madiwala)</option>
                        <option value="Marathahalli">Marathahalli (Munnekollal, Spice Garden)</option>
                        <option value="Jayanagar / JP Nagar">Jayanagar / JP Nagar (Banashankari, South)</option>
                        <option value="Hebbal / Yelahanka">Hebbal / Yelahanka (Manyata Tech Park, North)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-purple-900 block mb-0.5">Depot / Hub Address (Optional)</label>
                      <input
                        type="text"
                        className="form-input border-purple-300 focus:ring-purple-400 text-xs"
                        value={signupForm.hub_address}
                        onChange={e => updateSignup('hub_address', e.target.value)}
                        placeholder={`e.g. ${signupForm.zone} Terminal, Bangalore`}
                      />
                    </div>
                  </div>
                )}

                {/* 2. ADMIN: Secret Key Security Field */}
                {signupForm.role === 'admin' && (
                  <div className="p-3 bg-amber-50/80 rounded-xl border border-amber-200 space-y-2 mt-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                      <Lock size={14} className="text-amber-700" />
                      <span>Admin Security Key Required</span>
                    </div>
                    <p className="text-[11px] text-amber-800 leading-tight">
                      To prevent unauthorized administrator creation, enter the organization master secret key.
                    </p>
                    <div className="relative">
                      <input
                        type={showAdminSecret ? 'text' : 'password'}
                        className="form-input pr-10 border-amber-300 focus:ring-amber-400 font-mono text-xs"
                        value={signupForm.admin_secret_key}
                        onChange={e => updateSignup('admin_secret_key', e.target.value)}
                        placeholder="Enter master admin key"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminSecret(!showAdminSecret)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 cursor-pointer"
                      >
                        {showAdminSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <p className="text-[10px] text-amber-700/90 font-mono">
                      Master Key: <code className="bg-amber-100 px-1 py-0.5 rounded font-bold">WATER_ADMIN_2026</code>
                    </p>
                  </div>
                )}

                {/* 3. DRIVER: License & Experience */}
                {signupForm.role === 'driver' && (
                  <div className="p-3 bg-emerald-50/70 rounded-xl border border-emerald-200 space-y-2.5 mt-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                      <Award size={14} className="text-emerald-700" />
                      <span>Driver Credentials &amp; Work Area</span>
                    </div>

                    <div>
                      <label className="text-[11px] font-medium text-emerald-900 block mb-1">
                        Operating Zone / Work Area (Bangalore) *
                      </label>
                      <select
                        className="form-select border-emerald-300 focus:ring-emerald-400 text-xs w-full rounded-lg bg-white p-2 border font-medium text-gray-800"
                        value={signupForm.zone}
                        onChange={e => updateSignup('zone', e.target.value)}
                        required
                      >
                        <option value="Chandapura">Chandapura (Anekal, Suryacity, VBHC Vaibhava)</option>
                        <option value="Electronic City">Electronic City (Phase 1, Phase 2, Doddathoguru)</option>
                        <option value="Whitefield">Whitefield (ITPL, Kadugodi, Hope Farm)</option>
                        <option value="Koramangala">Koramangala (Sony World, ST Bed, Ejipura)</option>
                        <option value="HSR Layout">HSR Layout (Sectors 1-7, Agara, Silk Board)</option>
                        <option value="Sarjapur Road">Sarjapur Road (Bellandur, Carmelaram, Kasavanahalli)</option>
                        <option value="BTM Layout">BTM Layout (Tavarekere, Madiwala)</option>
                        <option value="Marathahalli">Marathahalli (Munnekollal, Spice Garden)</option>
                        <option value="Jayanagar / JP Nagar">Jayanagar / JP Nagar (Banashankari, South)</option>
                        <option value="Hebbal / Yelahanka">Hebbal / Yelahanka (Manyata Tech Park, North)</option>
                      </select>
                      <p className="text-[10px] text-emerald-800 mt-1">
                        ℹ Your local regional hub operator for this zone will assign delivery orders to you.
                      </p>
                    </div>

                    <div>
                      <label className="text-[11px] font-medium text-emerald-900 block mb-0.5">License Number *</label>
                      <input
                        type="text"
                        className="form-input border-emerald-300 focus:ring-emerald-400 uppercase font-mono text-xs"
                        value={signupForm.license_number}
                        onChange={e => updateSignup('license_number', e.target.value)}
                        placeholder="e.g. TN01-20230012345"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-emerald-900 block mb-0.5">Experience (Years)</label>
                      <input
                        type="number"
                        min="0"
                        max="40"
                        className="form-input border-emerald-300 focus:ring-emerald-400 text-xs"
                        value={signupForm.experience_years}
                        onChange={e => updateSignup('experience_years', e.target.value)}
                        placeholder="Years of commercial driving"
                      />
                    </div>
                  </div>
                )}

                {/* 3. CUSTOMER: Delivery Address */}
                {signupForm.role === 'customer' && (
                  <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200 space-y-1.5 mt-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                      <MapPin size={14} className="text-blue-700" />
                      <span>Primary Delivery Address (Optional)</span>
                    </div>
                    <textarea
                      rows={2}
                      className="form-textarea border-blue-300 focus:ring-blue-400 text-xs"
                      value={signupForm.address}
                      onChange={e => updateSignup('address', e.target.value)}
                      placeholder="e.g. 15, Gandhi Nagar, Anna Salai, Chennai"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary w-full py-2.5 mt-3 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {loading ? 'Creating Account...' : <><UserPlus size={16} /> Create Account</>}
                </button>
              </form>

              <div className="mt-4 pt-3 text-center border-t border-gray-100">
                <p className="text-xs text-gray-500">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setMode('signin')}
                    className="text-navy-700 font-bold hover:underline cursor-pointer"
                  >
                    Sign In
                  </button>
                </p>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-[10px] text-navy-400 mt-5">
          © 2026 AI WaterTanker · Intelligent Water Allocation &amp; Fleet Management
        </p>
      </div>
    </div>
  );
}
