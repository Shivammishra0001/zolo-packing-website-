import type { ComponentType } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AdminShell } from '@/components/layout/AdminShell';
import { RequirePermission, RequireStaff } from '@/components/layout/Guards';
import { Spinner } from '@/components/ui/Status';
import type { Permission } from '@/lib/types';

/** Lazy screen behind a permission. The API enforces the same permission on its data. */
const screen = (permission: Permission, importer: () => Promise<{ default: ComponentType }>) => async () => {
  const Page = (await importer()).default;
  return {
    Component: () => (
      <RequirePermission permission={permission}>
        <Page />
      </RequirePermission>
    ),
  };
};

export const router = createBrowserRouter([
  { path: '/login', lazy: async () => ({ Component: (await import('@/pages/LoginPage')).default }), HydrateFallback: Spinner },
  {
    element: (
      <RequireStaff>
        <AdminShell />
      </RequireStaff>
    ),
    HydrateFallback: Spinner,
    children: [
      { path: '/', lazy: screen('dashboard.view', () => import('@/pages/DashboardPage')) },
      { path: '/orders', lazy: screen('orders.view', () => import('@/pages/OrdersPage')) },
      { path: '/orders/:id', lazy: screen('orders.view', () => import('@/pages/OrderDetailPage')) },
      { path: '/quotes', lazy: screen('rfqs.view', () => import('@/pages/QuotesPage')) },
      { path: '/quotes/:id', lazy: screen('rfqs.view', () => import('@/pages/QuoteDetailPage')) },
      { path: '/products', lazy: screen('catalogue.manage', () => import('@/pages/ProductsPage')) },
      { path: '/products/:id', lazy: screen('catalogue.manage', () => import('@/pages/ProductEditPage')) },
      { path: '/customers', lazy: screen('customers.view', () => import('@/pages/CustomersPage')) },
      { path: '/customers/:id', lazy: screen('customers.view', () => import('@/pages/CustomerDetailPage')) },
      { path: '/staff', lazy: screen('staff.manage', () => import('@/pages/StaffPage')) },
      { path: '/audit', lazy: screen('audit.view', () => import('@/pages/AuditPage')) },
      { path: '*', lazy: async () => ({ Component: (await import('@/pages/NotFoundPage')).default }) },
    ],
  },
]);
