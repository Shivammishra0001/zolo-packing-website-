import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/context/theme';
import { cn, ROLE_LABEL } from '@/lib/format';
import { NAV } from '@/lib/navigation';
import type { StaffRole } from '@/lib/types';
import { IconButton } from '@/components/ui/Button';

/** Sidebar by role on desktop, a drawer on phones. Shares tokens with the shop but not its bottom tabs. */
export function AdminShell() {
  const { me, can, logout } = useAuth();
  const { resolved, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  if (!me) return null;
  const items = NAV.filter((n) => can(n.permission));

  const sidebar = (
    <div className="flex h-full flex-col gap-1 p-4 text-on-nav">
      <div className="mb-6 flex items-center gap-2 px-2">
        <img src="/logo.webp" alt="" className="size-8 rounded-lg bg-white" />
        <span className="font-bold">Zolo Admin</span>
      </div>
      <nav aria-label="Admin" className="flex flex-1 flex-col gap-1">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn('flex h-11 items-center gap-3 rounded-full px-4 text-sm font-medium', isActive ? 'bg-accent text-on-accent' : 'text-on-nav/80 hover:bg-white/10 hover:text-on-nav')
            }
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-4 rounded-2xl bg-white/5 p-3 text-sm text-on-nav">
        <p className="truncate font-semibold">{me.user.name}</p>
        <p className="truncate text-on-nav/70">{ROLE_LABEL[me.user.role as StaffRole]}</p>
        <button type="button" onClick={logout} className="mt-3 flex items-center gap-2 text-on-nav/80 hover:text-on-nav">
          <LogOut className="size-4" aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh bg-nav lg:block">{sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-nav">
            <div className="absolute top-3 right-3">
              <IconButton aria-label="Close menu" onClick={() => setOpen(false)} className="bg-white/10 text-on-nav">
                <X className="size-5" />
              </IconButton>
            </div>
            {sidebar}
          </aside>
        </div>
      )}

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-page/90 px-4 backdrop-blur lg:px-8">
          <IconButton aria-label="Open menu" className="lg:hidden" onClick={() => setOpen(true)}>
            <Menu className="size-5" />
          </IconButton>
          <span className="font-semibold lg:hidden">Zolo Admin</span>
          <div className="ml-auto">
            <IconButton aria-label={resolved === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => setPreference(resolved === 'dark' ? 'light' : 'dark')}>
              {resolved === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
            </IconButton>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
