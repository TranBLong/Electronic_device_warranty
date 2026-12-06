
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import WarrantyLookupPage from './pages/WarrantyLookupPage';
import DashboardPage from './pages/DashboardPage';
import ProductsPage from './pages/ProductsPage';
import WarrantyCardsPage from './pages/WarrantyCardsPage';
import RepairRequestsPage from './pages/RepairRequestsPage';
import UsersPage from './pages/UsersPage';
import PartsPage from './pages/PartsPage';
import CategoriesPage from './pages/CategoriesPage';
import ServiceCentersPage from './pages/ServiceCentersPage';
import ProfilePage from './pages/ProfilePage';
import InvoicesPage from './pages/InvoicesPage';
import NotificationsPage from './pages/NotificationsPage';
import FeedbacksPage from './pages/FeedbacksPage';
import AuditLogsPage from './pages/AuditLogsPage';
import type { UserRole } from './types';

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: UserRole[];
}) {
  const { isAuthenticated, user, hasRole } = useAuthStore();

  if (!isAuthenticated()) return <Navigate to="/login" replace />;
  if (roles && user && !hasRole(...roles)) return <Navigate to="/" replace />;

  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      {/* Các trang công khai, không yêu cầu đăng nhập */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/tra-cuu-bao-hanh" element={<WarrantyLookupPage />} />

      {/* Các trang yêu cầu đăng nhập */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="warranty-cards" element={<WarrantyCardsPage />} />
        <Route path="repair-requests" element={<RepairRequestsPage />} />

        <Route
          path="users"
          element={
            <ProtectedRoute roles={['Admin', 'Manager']}>
              <UsersPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="parts"
          element={
            <ProtectedRoute roles={['Admin', 'Manager', 'Technician', 'Receptionist']}>
              <PartsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="categories"
          element={
            <ProtectedRoute roles={['Admin', 'Manager']}>
              <CategoriesPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="service-centers"
          element={
            <ProtectedRoute roles={['Admin', 'Manager', 'Receptionist']}>
              <ServiceCentersPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="invoices"
          element={
            <ProtectedRoute roles={['Admin', 'Manager', 'Receptionist', 'Customer']}>
              <InvoicesPage />
            </ProtectedRoute>
          }
        />

        <Route path="notifications" element={<NotificationsPage />} />

        <Route
          path="audit-logs"
          element={
            <ProtectedRoute roles={['Admin']}>
              <AuditLogsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="feedbacks"
          element={
            <ProtectedRoute roles={['Admin', 'Manager', 'Customer', 'Technician']}>
              <FeedbacksPage />
            </ProtectedRoute>
          }
        />

        <Route path="profile" element={<ProfilePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
