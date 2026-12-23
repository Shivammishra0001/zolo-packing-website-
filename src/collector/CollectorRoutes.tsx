import { Routes, Route, Navigate, NavLink, useLocation } from "react-router-dom";
import { ClipboardList, LogOut } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthContext";
import CollectorHome from "./pages/CollectorHome";
import PickupDetail from "./pages/PickupDetail";

// Collection-partner app. Same mobile-first pattern as the sales portal: a
// phone held one-handed at the customer's door, navigation within thumb reach.
// The API enforces every permission; this guard only decides where people land.

function BottomNav() {
  const tab = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition";
  const { logout } = useAuthSession();
  return (
    <nav aria-label="Collector navigation" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-dark-200 bg-white pb-[env(safe-area-inset-bottom)]">
      <NavLink to="/collector" end className={({ isActive }) => `${tab} ${isActive ? "text-green-700" : "text-dark-400"}`}>
        <ClipboardList className="h-5 w-5" aria-hidden /> Pickups
      </NavLink>
      <button type="button" onClick={() => void logout()} className={`${tab} text-dark-400`}>
        <LogOut className="h-5 w-5" aria-hidden /> Sign out
      </button>
    </nav>
  );
}

function RequireCollector({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, role, authReady, openAuthModal } = useAuthSession();
  const loc = useLocation();
  // Wait for the server to verify the session, or a signed-in collector is
  // bounced to /login on every cold load.
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-dark-200 border-t-green-500" aria-label="Loading" />
      </div>
    );
  }
  if (!isAuthenticated) {
    openAuthModal({ tab: "login", pendingAction: { label: "open the collector app", run: () => {} } });
    return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  }
  if (role !== "collector") {
    return (
      <div className="px-6 py-20 text-center">
        <p className="text-lg font-bold text-dark-900">Collector app</p>
        <p className="mt-2 text-sm text-dark-600">This area is for Zolo collection partners. Ask an administrator to add you as a collector.</p>
      </div>
    );
  }
  return <>{children}</>;
}

export default function CollectorRoutes() {
  return (
    <RequireCollector>
      <div className="min-h-screen bg-dark-50 pb-20">
        {/* Absolute paths: rendered from a pathname branch in App, not a parent <Route>. */}
        <Routes>
          <Route path="/collector" element={<CollectorHome />} />
          <Route path="/collector/pickups/:id" element={<PickupDetail />} />
          <Route path="*" element={<Navigate to="/collector" replace />} />
        </Routes>
        <BottomNav />
      </div>
    </RequireCollector>
  );
}
