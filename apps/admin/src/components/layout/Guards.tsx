import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldOff } from 'lucide-react';
import { useAuth } from '@/context/auth';
import type { Permission } from '@/lib/types';
import { Spinner } from '@/components/ui/Status';

/** Signed-in staff only; everyone else goes to the sign-in page and comes back afterwards. */
export function RequireStaff({ children }: { children: ReactNode }) {
  const { me, checking } = useAuth();
  const location = useLocation();
  if (checking) return <Spinner label="Checking your session" />;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  return children;
}

/** A screen this role can't use. The API refuses the data too; this just explains it. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { can } = useAuth();
  if (can(permission)) return children;
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <ShieldOff className="mx-auto size-10 text-muted" aria-hidden />
      <h1 className="mt-4 text-xl font-bold">Not available for your role</h1>
      <p className="mt-2 text-sm text-muted">Ask an admin if you need access to this area.</p>
    </div>
  );
}
