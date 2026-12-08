import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDateTime, formatPaise } from '@/lib/format';
import type { Order } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';
import { ProductImage } from '@/components/sections/ProductCard';
import { OrderStatusBadge } from '@/components/sections/OrderStatusBadge';
import { ORDER_STATUS_LABEL } from '@/lib/format';
import { PaymentPanel } from '@/components/sections/PaymentPanel';
import { TotalsCard } from '@/components/sections/TotalsCard';

export default function OrderDetailPage() {
  const { id } = useParams();
  const order = useQuery<Order>(`/orders/${id}`);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (order.status === 'loading' && !order.data) return <Spinner label="Loading order" />;
  if (order.status === 'error') {
    return (
      <Page title="Order" back>
        {order.error.includes('not found') ? <EmptyState title="Order not found" /> : <ErrorState message={order.error} onRetry={order.reload} />}
      </Page>
    );
  }
  const o = order.data;
  if (!o) return null;
  const cancellable = o.status === 'PENDING_PAYMENT' || o.status === 'CONFIRMED';

  const cancel = async () => {
    setCancelling(true);
    setError(null);
    try {
      order.setData(await api.post<Order>(`/orders/${o.id}/cancel`));
      setConfirmCancel(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setCancelling(false);
    }
  };

  return (
    <Page title={o.number} back>
      <div className="lg:grid lg:grid-cols-[1fr_360px] lg:gap-8">
        <div className="space-y-5">
          <div className="flex items-center justify-between rounded-card bg-surface p-4">
            <span className="text-sm text-muted">Placed {formatDateTime(o.placedAt)}</span>
            <OrderStatusBadge status={o.status} />
          </div>

          <section aria-labelledby="timeline-title">
            <h2 id="timeline-title" className="mb-3 font-semibold">Status</h2>
            <ol className="rounded-card bg-surface p-4">
              {o.events.map((e, i) => (
                <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < o.events.length - 1 && <span className="absolute top-4 left-[7px] h-full w-0.5 bg-line" aria-hidden />}
                  <span className={cn('relative mt-1 size-4 shrink-0 rounded-full', i === o.events.length - 1 ? 'bg-accent ring-4 ring-accent/30' : 'bg-line')} aria-hidden />
                  <div className="text-sm">
                    <p className="font-semibold">{ORDER_STATUS_LABEL[e.status]}</p>
                    {e.note && <p className="text-muted">{e.note}</p>}
                    <p className="text-xs text-muted">{formatDateTime(e.at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="order-items-title">
            <h2 id="order-items-title" className="mb-3 font-semibold">Items</h2>
            <ul className="divide-y divide-line rounded-card bg-surface">
              {o.items.map((item) => (
                <li key={item.id} className="flex gap-3 p-3">
                  <ProductImage src={item.image} alt="" className="size-16 shrink-0 rounded-2xl p-1" />
                  <div className="min-w-0 flex-1 text-sm">
                    <Link to={`/products/${item.productSlug}`} className="font-semibold">
                      {item.productName}
                    </Link>
                    <p className="text-muted">
                      {item.skuLabel} · {item.quantity.toLocaleString('en-IN')} × {formatPaise(item.unitPriceMinor)}
                    </p>
                  </div>
                  <span className="text-sm tabular-nums">{formatPaise(item.lineSubtotalMinor)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="ship-title" className="rounded-card bg-surface p-4 text-sm">
            <h2 id="ship-title" className="mb-1 font-semibold">Delivery address</h2>
            <p>{o.shippingAddress.name}</p>
            <p className="text-muted">
              {o.shippingAddress.line1}
              {o.shippingAddress.line2 && `, ${o.shippingAddress.line2}`}, {o.shippingAddress.city} {o.shippingAddress.pincode}
            </p>
            <p className="text-muted">{o.shippingAddress.phone}</p>
          </section>
        </div>

        <aside className="mt-5 space-y-3 lg:mt-0">
          {o.paymentSession && <PaymentPanel order={o} onDone={() => order.reload()} />}
          <TotalsCard totals={o} />
          <p className="text-xs text-muted">Invoices and shipment tracking arrive with fulfilment (next phase).</p>
          {cancellable && (
            <Button variant="danger" block onClick={() => setConfirmCancel(true)}>
              Cancel order
            </Button>
          )}
          <InlineError message={error} />
        </aside>
      </div>

      <Sheet
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Cancel this order?"
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirmCancel(false)}>
              Keep order
            </Button>
            <Button variant="danger" className="flex-1" onClick={cancel} loading={cancelling}>
              Cancel order
            </Button>
          </div>
        }
      >
        <p className="text-sm text-muted">
          {o.status === 'CONFIRMED' ? 'Your payment will be refunded. ' : ''}This can't be undone.
        </p>
      </Sheet>
    </Page>
  );
}
