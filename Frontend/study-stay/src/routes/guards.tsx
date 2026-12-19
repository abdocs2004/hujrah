import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { homePathFor, useAuth } from '../context/AuthContext';
import { PageLoader } from '../components/ui';
import { AppShell } from '../components/layout/AppShell';
import { PublicLayout } from '../components/layout/PublicLayout';
import type { Role } from '../types';

export const RequireAuth = () => {
  const { user, loading, token } = useAuth();
  const location = useLocation();
  if (loading || (token && !user)) return <div className="grid min-h-screen place-items-center"><PageLoader /></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return <Outlet />;
};

export const RequireRole = ({ roles }: { roles: Role[] }) => {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) return <Navigate to={homePathFor(user.role)} replace />;
  return <Outlet />;
};

// صفحات تظهر للزائر داخل الواجهة العامة، وللمسجَّل داخل لوحته
export const AdaptiveLayout = () => {
  const { user, loading, token } = useAuth();
  if (loading || (token && !user)) return <div className="grid min-h-screen place-items-center"><PageLoader /></div>;
  return user ? <AppShell /> : <PublicLayout />;
};

export const RedirectHome = () => {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user?.role)} replace />;
};

export const RedirectTo = ({ to }: { to: string }) => {
  const params = useParams();
  const target = Object.entries(params).reduce((path, [key, value]) => path.replace(`:${key}`, String(value)), to);
  return <Navigate to={target} replace />;
};
