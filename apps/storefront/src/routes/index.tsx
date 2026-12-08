import type { ComponentType } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { RequireAuth } from '@/components/layout/RequireAuth';
import { Spinner } from '@/components/ui/Status';
import HomePage from '@/pages/HomePage';

// Pages load on demand so the first screen ships less JavaScript.
const load = (importer: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await importer()).default });

/** Same, for pages that need a signed-in user. */
const loadPrivate = (importer: () => Promise<{ default: ComponentType }>) => async () => {
  const Page = (await importer()).default;
  return {
    Component: () => (
      <RequireAuth>
        <Page />
      </RequireAuth>
    ),
  };
};

export const router = createBrowserRouter([
  {
    Component: AppShell,
    HydrateFallback: Spinner,
    children: [
      { path: '/', Component: HomePage },
      { path: '/shop', lazy: load(() => import('@/pages/ShopPage')) },
      { path: '/products/:slug', lazy: load(() => import('@/pages/ProductDetailPage')) },
      { path: '/download-app', lazy: load(() => import('@/pages/DownloadAppPage')) },
      { path: '/login', lazy: load(() => import('@/pages/LoginPage')) },
      { path: '/register', lazy: load(() => import('@/pages/RegisterPage')) },
      { path: '/cart', lazy: loadPrivate(() => import('@/pages/CartPage')) },
      { path: '/checkout', lazy: loadPrivate(() => import('@/pages/CheckoutPage')) },
      { path: '/orders', lazy: loadPrivate(() => import('@/pages/OrdersPage')) },
      { path: '/orders/:id', lazy: loadPrivate(() => import('@/pages/OrderDetailPage')) },
      { path: '/wishlist', lazy: loadPrivate(() => import('@/pages/WishlistPage')) },
      { path: '/profile', lazy: loadPrivate(() => import('@/pages/ProfilePage')) },
      { path: '/quotes', lazy: loadPrivate(() => import('@/pages/QuotesPage')) },
      { path: '/quotes/new', lazy: loadPrivate(() => import('@/pages/NewQuotePage')) },
      { path: '/quotes/:id', lazy: loadPrivate(() => import('@/pages/QuoteDetailPage')) },
      { path: '/addresses', lazy: loadPrivate(() => import('@/pages/AddressesPage')) },
      { path: '*', lazy: load(() => import('@/pages/NotFoundPage')) },
    ],
  },
]);
