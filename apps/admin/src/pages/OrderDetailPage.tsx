import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/context/auth';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime, formatPaise, ORDER_STATUS_LABEL } from '@/lib/format';
import type { OrderDetail, StaffOrderStatus } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Card, OrderBadge, PageHeader } from '@/components/ui/Kit';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';

const ACTION_LABEL: Record<StaffOrderStatus, string> = {
  PACKED: 'Mark packed',
  SHIPPED: 'Mark shipped',
  DELIVERED: 'Mark delivered',
  CANCELLED: 'Cancel order',
};

export default function OrderDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const order = useQuery<OrderDetail>(`/admin/orders/${id}`);
  const [pending, setPending] = useState<StaffOrderStatus | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (order.status === 'loading' && !order.data) return <Spinner label="Loading order" />;
  if (order.status === 'error') return order.error.includes('not found') ? <EmptyState title="Order not found" /> : <ErrorState message={order.error} onRetry={order.reload} />;
  const o = order.data;
  if (!o) return null;
  const a = o.shippingAddress;
  const gst = o.cgstMinor + o.sgstMinor + o.igstMinor;

  const apply = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      order.setData(await api.post<OrderDetail>(`/admin/orders/${o.id}/status`, { status: pending, note: note.trim() || undefined }));
      setPending(null);
      setNote('');
    } catch (e) {
      setError(errorMessage(e));
      order.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={o.number}
        subtitle={<>Placed {formatDateTime(o.placedAt)}{o.quoteVersion && <> · from quote <Link to={`/quotes/${o.quoteVersion.rfq.id}`} className="underline">{o.quoteVersion.rfq.number} v{o.quoteVersion.version}</Link></>}</>}
        actions={<OrderBadge status={o.status} />}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Items">
            <ul className="divide-y divide-line text-sm">
              {o.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3 py-2">
                  <span>
                    <span className="font-medium">{i.productName}</span> · {i.skuLabel} <span className="text-muted">({i.skuCode})</span>
                    <span className="block text-muted">
                      {i.quantity.toLocaleString('en-IN')} × {formatPaise(i.unitPriceMinor)} · GST {i.gstRateBps / 100}%
                    </span>
                  </span>
                  <span className="tabular-nums">{formatPaise(i.lineSubtotalMinor)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{formatPaise(o.subtotalMinor)}</dd></div>
              {o.igstMinor > 0 ? (
                <div className="flex justify-between"><dt className="text-muted">IGST</dt><dd className="tabular-nums">{formatPaise(o.igstMinor)}</dd></div>
              ) : (
                <div className="flex justify-between"><dt className="text-muted">CGST + SGST</dt><dd className="tabular-nums">{formatPaise(gst)}</dd></div>
              )}
              <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd className="tabular-nums">{formatPaise(o.shippingMinor)}</dd></div>
              <div className="flex justify-between font-bold"><dt>Total</dt><dd className="tabular-nums">{formatPaise(o.totalMinor)}</dd></div>
            </dl>
          </Card>

          <Card title="Timeline">
            <ol className="space-y-3 text-sm">
              {o.events.map((e) => (
                <li key={e.id}>
                  <p className="font-semibold">{ORDER_STATUS_LABEL[e.status]}</p>
                  {e.note && <p className="text-muted">{e.note}</p>}
                  <p className="text-xs text-muted">{formatDateTime(e.at)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <aside className="space-y-4">
          {can('orders.manage') && (
            <Card title="Next step">
              {o.allowedTransitions.length === 0 ? (
                <p className="text-sm text-muted">Nothing to do: this order is {ORDER_STATUS_LABEL[o.status].toLowerCase()}.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {o.allowedTransitions.map((t) => (
                    <Button key={t} variant={t === 'CANCELLED' ? 'danger' : 'primary'} block onClick={() => setPending(t)}>
                      {ACTION_LABEL[t]}
                    </Button>
                  ))}
                </div>
              )}
              <InlineError message={error} />
            </Card>
          )}
          <Card title="Customer">
            <p className="text-sm font-medium">
              {can('customers.view') ? <Link to={`/customers/${o.user.id}`} className="underline">{o.user.name}</Link> : o.user.name}
            </p>
            <p className="text-sm text-muted">{o.user.email ?? o.user.phone}</p>
            {o.user.membership && (
              <p className="mt-1 text-sm">
                {o.user.membership.organisation.name}
                {o.user.membership.organisation.gstin && <span className="block font-mono text-xs text-muted">GSTIN {o.user.membership.organisation.gstin}</span>}
              </p>
            )}
          </Card>
          <Card title="Deliver to">
            <p className="text-sm">{a.name}</p>
            <p className="text-sm text-muted">
              {a.line1}
              {a.line2 && `, ${a.line2}`}, {a.city}, {a.stateCode} {a.pincode}
            </p>
            <p className="text-sm text-muted">{a.phone}</p>
          </Card>
          <Card title="Payments">
            {o.payments.map((p) => (
              <p key={p.id} className="text-sm">
                {formatPaise(p.amountMinor)} · {p.status.toLowerCase()} · {p.provider}
              </p>
            ))}
          </Card>
        </aside>
      </div>

      <Sheet
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending ? `${ACTION_LABEL[pending]}?` : ''}
        footer={
          <Button variant={pending === 'CANCELLED' ? 'danger' : 'primary'} size="lg" block loading={busy} onClick={apply}>
            {pending ? ACTION_LABEL[pending] : ''}
          </Button>
        }
      >
        {pending === 'CANCELLED' && (
          <p className="mb-3 text-sm">
            Stock goes back on the shelf. {o.status === 'PENDING_PAYMENT' ? 'No payment was taken.' : 'The customer has paid: the order is marked "refund due".'}
          </p>
        )}
        <TextField label="Note for the timeline (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} hint="The customer sees this on their order." />
      </Sheet>
    </>
  );
}
