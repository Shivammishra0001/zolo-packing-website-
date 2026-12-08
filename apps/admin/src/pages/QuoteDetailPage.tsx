import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDate, formatDateTime, formatNumber, formatPaise, paiseToRupees, parseRupees } from '@/lib/format';
import type { QuoteVersion, RfqDetail, SkuOption } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { SkuPicker } from '@/components/SkuPicker';
import { Button, IconButton } from '@/components/ui/Button';
import { inputClass, TextField } from '@/components/ui/Field';
import { Card, OrderBadge, PageHeader, RfqBadge } from '@/components/ui/Kit';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';

type DraftLine = { sku: Pick<SkuOption, 'id' | 'code' | 'label' | 'gstRateBps' | 'available' | 'moq'> & { productName: string }; quantity: string; price: string };

const inDays = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
};

function QuoteView({ q, current }: { q: QuoteVersion; current?: boolean }) {
  return (
    <div className={cn('rounded-2xl border p-4', current ? 'border-ink' : 'border-line')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">Version {q.version}</span>
        <span className={q.isExpired ? 'text-error' : 'text-muted'}>
          {q.isExpired ? 'Expired' : 'Valid until'} {formatDateTime(q.validUntil)}
        </span>
      </div>
      <ul className="mt-2 divide-y divide-line text-sm">
        {q.lines.map((l) => (
          <li key={l.id} className="flex justify-between gap-3 py-1.5">
            <span>
              {l.productName} · {l.skuLabel} <span className="text-muted">({l.skuCode})</span> · {formatNumber(l.quantity)} × {formatPaise(l.unitPriceMinor)}
            </span>
            <span className="tabular-nums">{formatPaise(l.lineSubtotalMinor)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-right text-sm">
        GST {formatPaise(q.gstMinor)} · shipping {formatPaise(q.shippingMinor)} · <span className="font-bold">total {formatPaise(q.totalMinor)}</span>
      </p>
      {q.note && <p className="mt-2 rounded-xl bg-surface-2 p-2 text-sm">{q.note}</p>}
      {q.order && (
        <p className="mt-2 flex items-center gap-2 text-sm">
          Order <Link to={`/orders/${q.order.id}`} className="font-semibold underline">{q.order.number}</Link> <OrderBadge status={q.order.status} />
        </p>
      )}
    </div>
  );
}

export default function QuoteDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const rfq = useQuery<RfqDetail>(`/admin/rfqs/${id}`);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [shipping, setShipping] = useState('0');
  const [validUntil, setValidUntil] = useState(() => inDays(7));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');

  if (rfq.status === 'loading' && !rfq.data) return <Spinner label="Loading quote request" />;
  if (rfq.status === 'error') return rfq.error.includes('not found') ? <EmptyState title="Quote request not found" /> : <ErrorState message={rfq.error} onRetry={rfq.reload} />;
  const r = rfq.data;
  if (!r) return null;
  const open = r.status === 'SUBMITTED' || r.status === 'QUOTED';
  const canQuote = open && can('rfqs.quote');

  const startFromCurrent = () => {
    if (!r.currentQuote) return;
    setLines(
      r.currentQuote.lines.map((l) => ({
        sku: { id: l.skuId, code: l.skuCode, label: l.skuLabel, gstRateBps: l.gstRateBps, available: NaN, moq: NaN, productName: l.productName },
        quantity: String(l.quantity),
        price: paiseToRupees(l.unitPriceMinor),
      })),
    );
    setShipping(paiseToRupees(r.currentQuote.shippingMinor));
  };

  const parsed = lines.map((l) => ({ ...l, qty: Number(l.quantity), unit: parseRupees(l.price) }));
  const subtotal = parsed.reduce((s, l) => s + (Number.isInteger(l.qty) && l.unit ? l.qty * l.unit : 0), 0);
  const gst = parsed.reduce((s, l) => s + (Number.isInteger(l.qty) && l.unit ? Math.round((l.qty * l.unit * l.sku.gstRateBps) / 10_000) : 0), 0);
  const shippingMinor = parseRupees(shipping);

  const send = async () => {
    if (!parsed.length) return setError('Add at least one size to quote.');
    if (parsed.some((l) => !Number.isInteger(l.qty) || l.qty < 1)) return setError('Each line needs a whole-number quantity.');
    if (parsed.some((l) => !l.unit)) return setError('Each line needs a unit price, like 12.50.');
    if (shippingMinor === null) return setError('Enter shipping in rupees (0 for free).');
    setBusy(true);
    setError(null);
    try {
      const updated = await api.post<RfqDetail>(`/admin/rfqs/${r.id}/quotes`, {
        lines: parsed.map((l) => ({ skuId: l.sku.id, quantity: l.qty, unitPriceMinor: l.unit })),
        shippingMinor,
        validUntil: new Date(`${validUntil}T23:59:59+05:30`).toISOString(),
        note: note.trim(),
      });
      rfq.setData(updated);
      setLines([]);
      setNote('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    setError(null);
    try {
      rfq.setData(await api.post<RfqDetail>(`/admin/rfqs/${r.id}/decline`, { reason: reason.trim() }));
      setDeclining(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={r.title} subtitle={`${r.number} · received ${formatDateTime(r.createdAt)}`} actions={<RfqBadge status={r.status} />} />

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="What the buyer asked for">
            <ul className="divide-y divide-line text-sm">
              {r.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-3 py-2">
                  <span>{l.description}</span>
                  <span className="shrink-0 tabular-nums">{formatNumber(l.quantity)} units</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">
              Deliver to {r.pincode}
              {r.neededBy && ` · needed by ${formatDate(r.neededBy)}`}
            </p>
            {r.notes && <p className="mt-2 rounded-xl bg-surface-2 p-3 text-sm whitespace-pre-line">{r.notes}</p>}
            {r.declineReason && <p className="mt-2 text-sm text-error">Declined: {r.declineReason}</p>}
          </Card>

          {(r.currentQuote || r.previousQuotes.length > 0) && (
            <Card title="Quotes sent">
              <div className="space-y-3">
                {r.currentQuote && <QuoteView q={r.currentQuote} current />}
                {r.previousQuotes.map((q) => (
                  <QuoteView key={q.id} q={q} />
                ))}
              </div>
            </Card>
          )}

          {canQuote && (
            <Card
              title={r.currentQuote ? `New version (v${r.currentQuote.version + 1})` : 'Prepare quote'}
              actions={r.currentQuote && lines.length === 0 && <Button variant="ghost" size="sm" onClick={startFromCurrent}>Start from current</Button>}
            >
              <p className="mb-3 text-sm text-muted">Quote catalogue sizes so the order can hold stock. A negotiated quote may go below the usual MOQ. Sent versions can't be edited.</p>
              <SkuPicker onPick={(s) => setLines((ls) => [...ls, { sku: { ...s, productName: s.product.name }, quantity: '', price: paiseToRupees(s.basePriceMinor) }])} />
              {lines.length > 0 && (
                <ul className="mt-4 space-y-3">
                  {lines.map((l, i) => (
                    <li key={`${l.sku.id}-${i}`} className="flex flex-wrap items-end gap-2 rounded-2xl bg-surface-2 p-3">
                      <div className="min-w-48 flex-1 text-sm">
                        <p className="font-medium">{l.sku.productName} · {l.sku.label}</p>
                        <p className="text-muted">
                          {l.sku.code} · GST {l.sku.gstRateBps / 100}%{Number.isFinite(l.sku.available) && ` · ${formatNumber(l.sku.available)} free`}
                        </p>
                      </div>
                      <TextField className="w-28" label="Quantity" inputMode="numeric" value={l.quantity} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value.replace(/\D/g, '') } : x)))} />
                      <TextField className="w-32" label="Unit price (₹)" inputMode="decimal" value={l.price} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                      <IconButton aria-label={`Remove ${l.sku.code}`} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                        <Trash2 className="size-5" />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <TextField label="Shipping (₹)" inputMode="decimal" value={shipping} onChange={(e) => setShipping(e.target.value)} hint={`Priced for delivery to ${r.pincode}.`} />
                <TextField label="Valid until" type="date" min={inDays(1)} max={inDays(90)} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} hint="End of that day, India time. At most 90 days." />
              </div>
              <label className="mt-3 block">
                <span className="mb-1.5 block text-sm font-medium">Note to the buyer (optional)</span>
                <textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={`${inputClass} h-auto py-3`} placeholder="Lead time, print details, payment terms…" />
              </label>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <p className="text-sm">
                  Subtotal {formatPaise(subtotal)} · GST {formatPaise(gst)} · <span className="font-bold">Total {formatPaise(subtotal + gst + (shippingMinor ?? 0))}</span>
                </p>
                <Button onClick={send} loading={busy}>Send quote</Button>
              </div>
              <InlineError message={error} />
            </Card>
          )}
        </div>

        <aside className="space-y-4">
          <Card title="Buyer">
            <p className="text-sm font-medium">{can('customers.view') ? <Link to={`/customers/${r.user.id}`} className="underline">{r.user.name}</Link> : r.user.name}</p>
            <p className="text-sm text-muted">{r.user.email ?? r.user.phone}</p>
            {r.organisation && (
              <p className="mt-2 text-sm">
                {r.organisation.name}
                <span className="block font-mono text-xs text-muted">{r.organisation.gstin ? `GSTIN ${r.organisation.gstin}` : 'No GSTIN'}</span>
              </p>
            )}
          </Card>
          {canQuote && (
            <Button variant="secondary" block onClick={() => setDeclining(true)}>
              Decline request
            </Button>
          )}
        </aside>
      </div>

      <Sheet
        open={declining}
        onClose={() => setDeclining(false)}
        title="Decline this request?"
        footer={<Button variant="danger" size="lg" block loading={busy} disabled={reason.trim().length < 3} onClick={decline}>Decline</Button>}
      >
        <TextField label="Reason (the buyer sees this)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} />
        <InlineError message={error} />
      </Sheet>
    </>
  );
}
