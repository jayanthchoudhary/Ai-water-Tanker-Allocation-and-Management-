import { createContext, useContext, useState, useEffect } from 'react';
import apiClient from '../services/apiClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem('user');
    if (stored) {
      try { setUser(JSON.parse(stored)); }
      catch { localStorage.removeItem('user'); }
    }
    setLoading(false);
  }, []);

  const login = async (email, password, role) => {
    const res = await apiClient.post('/auth/login', { email, password, role });
    const { user: userData, token } = res.data;
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('auth_token', token);
    setUser(userData);
    return userData;
  };

  const register = async (payload) => {
    const res = await apiClient.post('/auth/register', payload);
    const { user: userData, token } = res.data;
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('auth_token', token);
    setUser(userData);
    return userData;
  };

  const logout = () => {
    apiClient.post('/auth/logout').catch(() => {});
    localStorage.removeItem('user');
    localStorage.removeItem('auth_token');
    setUser(null);
  };

  const updateUser = (data) => {
    const updated = { ...user, ...data };
    localStorage.setItem('user', JSON.stringify(updated));
    setUser(updated);
  };

  return (
    <AuthContext.Provider value={{ user, login, register, logout, updateUser, loading, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
