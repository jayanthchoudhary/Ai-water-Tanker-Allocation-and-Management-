import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// Layout
import AppLayout from './components/layout/AppLayout';

// Auth
import LoginPage from './pages/auth/LoginPage';

// Admin Pages
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminOrders from './pages/admin/AdminOrders';
import AdminTankers from './pages/admin/AdminTankers';
import AdminDrivers from './pages/admin/AdminDrivers';
import AdminAllocations from './pages/admin/AdminAllocations';
import AdminTracking from './pages/admin/AdminTracking';
import AdminPredictions from './pages/admin/AdminPredictions';
import AdminDeliveries from './pages/admin/AdminDeliveries';
import AdminAnalytics from './pages/admin/AdminAnalytics';
import AdminUsers from './pages/admin/AdminUsers';
import AdminSettings from './pages/admin/AdminSettings';

// Customer Pages
import CustomerDashboard from './pages/customer/CustomerDashboard';
import CustomerCreateOrder from './pages/customer/CustomerCreateOrder';
import CustomerOrders from './pages/customer/CustomerOrders';
import CustomerTrack from './pages/customer/CustomerTrack';
import CustomerHistory from './pages/customer/CustomerHistory';

// Driver Pages
import DriverDashboard from './pages/driver/DriverDashboard';
import DriverDeliveries from './pages/driver/DriverDeliveries';
import DriverRoute from './pages/driver/DriverRoute';
import DriverUpdateStatus from './pages/driver/DriverUpdateStatus';
import DriverHistory from './pages/driver/DriverHistory';

// Operator Pages
import OperatorDashboard from './pages/operator/OperatorDashboard';
import OperatorOrders from './pages/operator/OperatorOrders';
import OperatorFleet from './pages/operator/OperatorFleet';
import OperatorTracking from './pages/operator/OperatorTracking';

// Shared Pages
import ProfilePage from './pages/shared/ProfilePage';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public */}
        <Route path="/login" element={<LoginPage />} />

        {/* Admin Routes */}
        <Route path="/admin" element={<AppLayout allowedRole="admin" />}>
          <Route index element={<AdminDashboard />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="tankers" element={<AdminTankers />} />
          <Route path="drivers" element={<AdminDrivers />} />
          <Route path="allocations" element={<AdminAllocations />} />
          <Route path="tracking" element={<AdminTracking />} />
          <Route path="predictions" element={<AdminPredictions />} />
          <Route path="deliveries" element={<AdminDeliveries />} />
          <Route path="analytics" element={<AdminAnalytics />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="settings" element={<AdminSettings />} />
        </Route>

        {/* Customer Routes */}
        <Route path="/customer" element={<AppLayout allowedRole="customer" />}>
          <Route index element={<CustomerDashboard />} />
          <Route path="create-order" element={<CustomerCreateOrder />} />
          <Route path="orders" element={<CustomerOrders />} />
          <Route path="track" element={<CustomerTrack />} />
          <Route path="history" element={<CustomerHistory />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>

        {/* Driver Routes */}
        <Route path="/driver" element={<AppLayout allowedRole="driver" />}>
          <Route index element={<DriverDashboard />} />
          <Route path="deliveries" element={<DriverDeliveries />} />
          <Route path="route" element={<DriverRoute />} />
          <Route path="update-status" element={<DriverUpdateStatus />} />
          <Route path="history" element={<DriverHistory />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>

        {/* Operator Routes */}
        <Route path="/operator" element={<AppLayout allowedRole="operator" />}>
          <Route index element={<OperatorDashboard />} />
          <Route path="orders" element={<OperatorOrders />} />
          <Route path="fleet" element={<OperatorFleet />} />
          <Route path="tracking" element={<OperatorTracking />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>

        {/* Default redirect */}
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
