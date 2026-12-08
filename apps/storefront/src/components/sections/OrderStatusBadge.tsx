import type { OrderStatus } from '@/lib/types';
import { cn, ORDER_STATUS_LABEL } from '@/lib/format';


const tone: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'bg-surface-2 text-ink',
  PAYMENT_FAILED: 'bg-error-surface text-error',
  CONFIRMED: 'bg-accent text-on-accent',
  PACKED: 'bg-accent text-on-accent',
  SHIPPED: 'bg-accent text-on-accent',
  DELIVERED: 'bg-nav text-on-nav',
  CANCELLED: 'bg-surface-2 text-muted',
  EXPIRED: 'bg-surface-2 text-muted',
};

/** Status shown as text, not colour alone. */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <span className={cn('rounded-full px-3 py-1 text-xs font-semibold', tone[status])}>{ORDER_STATUS_LABEL[status]}</span>;
}
