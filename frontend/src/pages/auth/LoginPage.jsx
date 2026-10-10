import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { Droplets, LogIn, User, Truck, Shield, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

// Credentials match seed_data.sql — update when DB changes
const quickLogins = [
  { role: 'admin',    email: 'admin@watertanker.com',   password: 'admin123',   label: 'Admin',    icon: Shield, color: 'bg-navy-800 hover:bg-navy-900' },
  { role: 'customer', email: 'rajan@gmail.com',          password: 'rajan123',   label: 'Customer', icon: User,   color: 'bg-blue-600 hover:bg-blue-700' },
  { role: 'driver',   email: 'selvam.driver@gmail.com',  password: 'selvam123',  label: 'Driver',   icon: Truck,  color: 'bg-emerald-600 hover:bg-emerald-700' },
];

export default function LoginPage() {
  const { login, isAuthenticated, user } = useAuth();
  const { error: showError } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('admin');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={`/${user?.role}`} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const loggedUser = await login(email, password, role);
      navigate(`/${loggedUser.role}`);
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (ql) => {
    setLoading(true);
    try {
      const loggedUser = await login(ql.email, ql.password, ql.role);
      navigate(`/${loggedUser.role}`);
    } catch (err) {
      showError(err.response?.data?.detail || err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-navy-950 p-4">
      <div className="w-full max-w-md">
        {/* Brand */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center p-3 bg-white/10 rounded-2xl mb-4">
            <Droplets size={36} className="text-blue-300" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">AI WaterTanker</h1>
          <p className="text-sm text-navy-300 mt-1">AI Water Tanker Allocation &amp; Management</p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-2xl shadow-2xl p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-1">Sign In</h2>
          <p className="text-xs text-gray-500 mb-5">Enter your credentials to access the system</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="form-label">Email</label>
              <input
                type="email"
                className="form-input"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="admin@watertanker.com"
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
              <label className="form-label">Login As</label>
              <select className="form-select" value={role} onChange={e => setRole(e.target.value)}>
                <option value="admin">Administrator</option>
                <option value="customer">Customer</option>
                <option value="driver">Driver</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full py-2.5"
            >
              {loading ? 'Signing in...' : <><LogIn size={16} /> Sign In</>}
            </button>
          </form>

          {/* Demo Credentials */}
          <div className="mt-5 p-3 bg-navy-50 rounded-lg border border-navy-100">
            <p className="text-[10px] font-semibold text-navy-700 uppercase tracking-wider mb-2">Demo Login Credentials</p>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-gray-500">
                  <th className="text-left font-medium pb-1">Role</th>
                  <th className="text-left font-medium pb-1">Email</th>
                  <th className="text-left font-medium pb-1">Password</th>
                </tr>
              </thead>
              <tbody className="text-gray-700">
                {quickLogins.map(q => (
                  <tr key={q.role}>
                    <td className="py-0.5 font-medium capitalize">{q.role}</td>
                    <td className="py-0.5 font-mono text-[11px]">{q.email}</td>
                    <td className="py-0.5 font-mono text-[11px]">{q.password}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Quick Login */}
          <div className="mt-4 pt-4 border-t border-gray-100">
            <p className="text-xs text-gray-500 text-center mb-3">Or click to login instantly</p>
            <div className="grid grid-cols-3 gap-2">
              {quickLogins.map(ql => (
                <button
                  key={ql.role}
                  onClick={() => handleQuickLogin(ql)}
                  disabled={loading}
                  className={`flex flex-col items-center gap-1.5 p-3 rounded-lg text-white transition-colors cursor-pointer ${ql.color}`}
                >
                  <ql.icon size={18} />
                  <span className="text-xs font-medium">{ql.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="text-center text-[10px] text-navy-400 mt-6">
          © 2026 AI WaterTanker · AI Water Tanker Allocation System
        </p>
      </div>
    </div>
  );
}
