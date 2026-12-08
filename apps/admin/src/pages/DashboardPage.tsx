import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { formatDateTime, formatNumber, formatPaise, ORDER_STATUS_LABEL } from '@/lib/format';
import type { Dashboard, OrderStatus } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Card, PageHeader, Stat } from '@/components/ui/Kit';
import { ErrorState, Spinner } from '@/components/ui/Status';

const STATUS_ORDER: OrderStatus[] = ['PENDING_PAYMENT', 'CONFIRMED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'PAYMENT_FAILED', 'EXPIRED'];

/** Live figures only. Each card appears only when the role is allowed that data (the API leaves it out otherwise). */
export default function DashboardPage() {
  const { me, can } = useAuth();
  const dash = useQuery<Dashboard>('/admin/dashboard');

  if (dash.status === 'loading' && !dash.data) return <Spinner label="Loading dashboard" />;
  if (dash.status === 'error') return <ErrorState message={dash.error} onRetry={dash.reload} />;
  const d = dash.data;
  if (!d) return null;

  return (
    <>
      <PageHeader title={`Hello, ${me?.user.name.split(' ')[0] ?? ''}`} subtitle={`Live figures as of ${formatDateTime(d.generatedAt)}`} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {d.orders && (
          <>
            <Link to="/orders?status=CONFIRMED" className="block"><Stat label="To pack" value={formatNumber(d.orders.toPack)} hint="Paid, not packed" /></Link>
            <Link to="/orders?status=PACKED" className="block"><Stat label="To ship" value={formatNumber(d.orders.toShip)} hint="Packed, not shipped" /></Link>
          </>
        )}
        {d.sales30d && <Stat label="Sales, last 30 days" value={formatPaise(d.sales30d.totalMinor)} hint={`${formatNumber(d.sales30d.orderCount)} paid orders, cancelled excluded`} />}
        {d.rfqs && (
          <Link to="/quotes?status=SUBMITTED" className="block"><Stat label="Quotes to send" value={formatNumber(d.rfqs.awaitingQuote)} hint={`${formatNumber(d.rfqs.awaitingBuyer)} waiting on the buyer`} /></Link>
        )}
        {d.customers && <Stat label="Customers" value={formatNumber(d.customers.total)} hint={`${formatNumber(d.customers.newLast30)} new in 30 days · ${formatNumber(d.customers.business)} business`} />}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {d.orders && (
          <Card title="Orders by status">
            <ul className="divide-y divide-line text-sm">
              {STATUS_ORDER.map((s) => (
                <li key={s}>
                  <Link to={`/orders?status=${s}`} className="flex justify-between py-2 hover:underline">
                    <span>{ORDER_STATUS_LABEL[s]}</span>
                    <span className="font-semibold tabular-nums">{formatNumber(d.orders?.byStatus[s] ?? 0)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {d.lowStock && (
          <Card title="Low stock">
            {d.lowStock.length === 0 ? (
              <p className="text-sm text-muted">Every live size can fill at least one minimum order.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {d.lowStock.map((s) => (
                  <li key={s.skuId} className="flex items-center gap-3 py-2">
                    <AlertTriangle className="size-4 shrink-0 text-error" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">
                      {can('catalogue.manage') ? (
                        <Link to={`/products/${s.productId}`} className="hover:underline">
                          {s.productName} · {s.label}
                        </Link>
                      ) : (
                        `${s.productName} · ${s.label}`
                      )}{' '}
                      <span className="text-muted">({s.code})</span>
                    </span>
                    <span className="tabular-nums">
                      {formatNumber(s.available)} / MOQ {formatNumber(s.moq)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
