import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Heart, Home, Package, ShoppingBag, User } from 'lucide-react';
import { useEffect } from 'react';
import { useCart } from '@/context/cart';
import { cn } from '@/lib/format';
import { Logo } from '@/components/ui/Logo';

const tabs = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/wishlist', label: 'Wishlist', icon: Heart },
  { to: '/orders', label: 'Orders', icon: Package },
  { to: '/profile', label: 'Profile', icon: User },
];

const desktopNav: { to: string; label: string; end?: boolean }[] = [
  { to: '/', label: 'Home', end: true },
  { to: '/shop', label: 'Shop' },
  { to: '/download-app', label: 'Get the app' },
  ...tabs.slice(1).map(({ to, label }) => ({ to, label })),
];

function CartButton() {
  const { cart } = useCart();
  const count = cart?.itemCount ?? 0;
  return (
    <NavLink
      to="/cart"
      aria-label={count ? `Cart, ${count} items` : 'Cart'}
      className="relative inline-flex size-11 items-center justify-center rounded-full bg-surface text-ink hover:bg-surface-2"
    >
      <ShoppingBag className="size-5" />
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-xs font-bold text-on-accent">
          {count}
        </span>
      )}
    </NavLink>
  );
}

/** Header on every screen; floating bottom tabs on phones and tablets; full nav on desktop. */
export function AppShell() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  // The product page and checkout have their own sticky action bar in place of the tabs.
  const hideTabs = /^\/(products\/|checkout|cart)/.test(pathname);

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent">
        Skip to content
      </a>
      <header className="safe-top sticky top-0 z-30 bg-page/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 lg:px-8">
          <Logo />
          <nav aria-label="Main" className="ml-6 hidden flex-1 items-center gap-1 lg:flex">
            {desktopNav.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  cn('rounded-full px-4 py-2 text-sm font-medium', isActive ? 'bg-accent text-on-accent' : 'text-ink hover:bg-surface')
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto">
            <CartButton />
          </div>
        </div>
      </header>

      <main id="main">
        <Outlet />
      </main>

      {!hideTabs && (
        <nav aria-label="Tabs" className="safe-bottom fixed inset-x-0 bottom-0 z-30 px-4 pb-4 lg:hidden">
          <ul className="mx-auto flex max-w-md items-center justify-between rounded-full bg-nav p-2 shadow-2xl shadow-black/30">
            {tabs.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors',
                      isActive ? 'bg-accent text-on-accent' : 'text-on-nav/70 hover:text-on-nav',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className="size-5" aria-hidden />
                      <span className={isActive ? '' : 'sr-only'}>{label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
