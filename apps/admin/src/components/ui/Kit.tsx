import type { ReactNode } from 'react';
import type { OrderStatus, RfqStatus } from '@/lib/types';
import { cn, ORDER_STATUS_LABEL, RFQ_STATUS_LABEL } from '@/lib/format';

/** Page heading with optional actions on the right. */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold lg:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-card bg-surface p-4 lg:p-5', className)}>
      {(title || actions) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const orderTone: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'bg-surface-2 text-ink',
  PAYMENT_FAILED: 'bg-error-surface text-error',
  CONFIRMED: 'bg-accent text-on-accent',
  PACKED: 'bg-accent/60 text-on-accent',
  SHIPPED: 'bg-ink text-page',
  DELIVERED: 'bg-surface-2 text-success',
  CANCELLED: 'bg-surface-2 text-muted',
  EXPIRED: 'bg-surface-2 text-muted',
};
export const OrderBadge = ({ status }: { status: OrderStatus }) => (
  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', orderTone[status])}>{ORDER_STATUS_LABEL[status]}</span>
);

const rfqTone: Record<RfqStatus, string> = {
  SUBMITTED: 'bg-accent text-on-accent',
  QUOTED: 'bg-surface-2 text-ink',
  ACCEPTED: 'bg-ink text-page',
  DECLINED: 'bg-error-surface text-error',
  CANCELLED: 'bg-surface-2 text-muted',
};
export const RfqBadge = ({ status }: { status: RfqStatus }) => (
  <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', rfqTone[status])}>{RFQ_STATUS_LABEL[status]}</span>
);

export const Pill = ({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'error' }) => (
  <span
    className={cn(
      'rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
      tone === 'accent' ? 'bg-accent text-on-accent' : tone === 'error' ? 'bg-error-surface text-error' : 'bg-surface-2 text-ink',
    )}
  >
    {children}
  </span>
);

/** Responsive table: scrolls sideways on small screens instead of squashing columns. */
export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-card bg-surface">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-line text-xs text-muted uppercase">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-4 py-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-card bg-surface p-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}
