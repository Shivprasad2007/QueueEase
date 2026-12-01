import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { PageLoader, EmptyState } from '../ui/Common.jsx';
import { roleHome } from '../../lib/navigation.js';
import Button from '../ui/Button.jsx';

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

export function RoleGate({ roles }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) {
    return <Navigate to={roleHome[user.role] || '/login'} replace />;
  }
  return <Outlet />;
}

export function RoleHomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={roleHome[user.role] || '/login'} replace />;
}

export function UnauthorizedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-50 p-6">
      <div className="card w-full max-w-md p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <ShieldAlert className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-navy-900">Access not permitted</h1>
        <p className="mt-2 text-sm text-ink-soft">
          Your account does not have permission to open this area.
        </p>
        <Button className="mt-5" onClick={() => window.history.back()}>
          Go back
        </Button>
      </div>
    </div>
  );
}

export function AppNotFoundPage() {
  return (
    <div className="card">
      <EmptyState
        icon={ShieldAlert}
        title="Page not found"
        description="The page you followed does not exist in your workspace."
        action={<Button onClick={() => window.history.back()}>Go back</Button>}
      />
    </div>
  );
}
