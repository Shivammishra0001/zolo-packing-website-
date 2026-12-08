import { FileText, History, LayoutDashboard, Package, ShoppingBag, UserCog, Users, type LucideIcon } from 'lucide-react';
import type { Permission } from './types';

/** Sidebar entries. Each shows only for roles that hold its permission (see apps/api/src/auth/permissions.ts). */
export const NAV: { to: string; label: string; icon: LucideIcon; permission: Permission }[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view' },
  { to: '/orders', label: 'Orders', icon: ShoppingBag, permission: 'orders.view' },
  { to: '/quotes', label: 'Quotes', icon: FileText, permission: 'rfqs.view' },
  { to: '/products', label: 'Products & stock', icon: Package, permission: 'catalogue.manage' },
  { to: '/customers', label: 'Customers', icon: Users, permission: 'customers.view' },
  { to: '/staff', label: 'Staff & roles', icon: UserCog, permission: 'staff.manage' },
  { to: '/audit', label: 'Audit log', icon: History, permission: 'audit.view' },
];
