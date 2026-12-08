import type { OrderStatus, RfqStatus, StaffRole } from './types';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

/** Money from the API is integer paise. 12500 → "₹125.00". */
export const formatPaise = (minor: number) => inr.format(minor / 100);
export const formatNumber = (n: number) => n.toLocaleString('en-IN');
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "₹125.50" or "125.5" typed by staff → 12550 paise. Null if it isn't a valid amount. */
export function parseRupees(input: string): number | null {
  const clean = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole, frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}
export const paiseToRupees = (minor: number) => (minor / 100).toFixed(2).replace(/\.00$/, '');

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

export const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '/');

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'Awaiting payment',
  PAYMENT_FAILED: 'Payment failed',
  CONFIRMED: 'Confirmed',
  PACKED: 'Packed',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

export const RFQ_STATUS_LABEL: Record<RfqStatus, string> = {
  SUBMITTED: 'Needs quote',
  QUOTED: 'Quoted',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  CANCELLED: 'Withdrawn',
};

export const ROLE_LABEL: Record<StaffRole, string> = {
  ADMIN: 'Admin',
  CATALOG_MANAGER: 'Catalogue manager',
  ORDER_MANAGER: 'Order manager',
  SUPPORT: 'Support',
};

export const ROLE_DESCRIPTION: Record<StaffRole, string> = {
  ADMIN: 'Everything, including staff accounts and the audit log',
  CATALOG_MANAGER: 'Products, sizes, prices and stock',
  ORDER_MANAGER: 'Orders, fulfilment, customers and quotes',
  SUPPORT: 'Read-only orders, customers and quotes',
};

/**
 * Product images saved as "/images/..." are files served by the storefront, so the admin portal loads them
 * from the shop's origin (VITE_SHOP_URL; in development the shop runs on :5173). HTTPS URLs pass through.
 */
const SHOP_URL = (import.meta.env.VITE_SHOP_URL?.trim() || (import.meta.env.DEV ? 'http://localhost:5173' : '')).replace(/\/+$/, '');
export const imageSrc = (src: string | null) => (src && src.startsWith('/') ? `${SHOP_URL}${src}` : src);
