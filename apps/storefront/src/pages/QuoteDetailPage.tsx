import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Check, MapPin } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDate, formatDateTime, formatPaise } from '@/lib/format';
import type { Address, Order, QuoteVersion, Rfq } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';
import { ProductImage } from '@/components/sections/ProductCard';
import { RfqStatusBadge } from '@/components/sections/RfqStatusBadge';

function QuoteCard({ quote, current }: { quote: QuoteVersion; current?: boolean }) {
  return (
    <div className={cn('rounded-card bg-surface p-4', current && 'ring-2 ring-accent')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Quote v{quote.version}</h3>
        <p className={cn('text-sm', quote.isExpired ? 'text-error' : 'text-muted')}>
          {quote.isExpired ? 'Expired' : 'Valid until'} {formatDateTime(quote.validUntil)}
        </p>
      </div>
      {quote.note && <p className="mt-2 rounded-2xl bg-surface-2 p-3 text-sm">{quote.note}</p>}
      <ul className="mt-3 divide-y divide-line">
        {quote.lines.map((l) => (
          <li key={l.id} className="flex gap-3 py-3">
            <ProductImage src={l.image} alt="" className="size-14 shrink-0 rounded-2xl p-1" />
            <div className="min-w-0 flex-1 text-sm">
              <Link to={`/products/${l.productSlug}`} className="font-semibold">
                {l.productName}
              </Link>
              <p className="text-muted">
                {l.skuLabel} · {l.quantity.toLocaleString('en-IN')} × {formatPaise(l.unitPriceMinor)} · GST {l.gstRateBps / 100}%
              </p>
            </div>
            <span className="text-sm tabular-nums">{formatPaise(l.lineSubtotalMinor)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-2 space-y-1 border-t border-line pt-3 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="tabular-nums">{formatPaise(quote.subtotalMinor)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">GST</dt><dd className="tabular-nums">{formatPaise(quote.gstMinor)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Shipping</dt><dd className="tabular-nums">{quote.shippingMinor ? formatPaise(quote.shippingMinor) : 'Free'}</dd></div>
        <div className="flex justify-between pt-1 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{formatPaise(quote.totalMinor)}</dd></div>
      </dl>
    </div>
  );
}

export default function QuoteDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const rfq = useQuery<Rfq>(`/rfqs/${id}`);
  const addresses = useQuery<{ items: Address[] }>('/addresses');
  const [accepting, setAccepting] = useState(false);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'accept' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (rfq.status === 'loading' && !rfq.data) return <Spinner label="Loading quote request" />;
  if (rfq.status === 'error') {
    return (
      <Page title="Quote request" back>
        {rfq.error.includes('not found') ? <EmptyState title="Quote request not found" /> : <ErrorState message={rfq.error} onRetry={rfq.reload} />}
      </Page>
    );
  }
  const r = rfq.data;
  if (!r) return null;
  const quote = r.currentQuote;
  const canAccept = r.status === 'QUOTED' && quote && !quote.isExpired;
  const matching = (addresses.data?.items ?? []).filter((a) => a.pincode === r.pincode);
  const chosen = addressId ?? matching.find((a) => a.isDefault)?.id ?? matching[0]?.id ?? null;

  const accept = async () => {
    if (!quote || !chosen) return;
    setBusy('accept');
    setError(null);
    try {
      const res = await api.post<{ rfq: Rfq; order: Order }>(`/rfqs/${r.id}/accept`, { quoteVersionId: quote.id, addressId: chosen });
      navigate(`/orders/${res.order.id}`);
    } catch (e) {
      setError(errorMessage(e));
      rfq.reload();
    } finally {
      setBusy(null);
    }
  };

  const withdraw = async () => {
    setBusy('cancel');
    setError(null);
    try {
      rfq.setData(await api.post<Rfq>(`/rfqs/${r.id}/cancel`));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page title={r.title} back>
      <div className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-8">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-surface p-4">
            <span className="text-sm text-muted">
              {r.number} · sent {formatDate(r.createdAt)}
              {r.organisation && ` · ${r.organisation.name}`}
            </span>
            <RfqStatusBadge status={r.status} />
          </div>

          {r.status === 'SUBMITTED' && (
            <p className="rounded-card bg-surface-2 p-4 text-sm">Our team is preparing your quote. You'll see it here as soon as it's ready.</p>
          )}
          {r.status === 'DECLINED' && (
            <p className="rounded-card bg-error-surface p-4 text-sm text-error">We can't supply this request{r.declineReason ? `: ${r.declineReason}` : '.'}</p>
          )}

          {quote && (
            <section aria-labelledby="quote-title" className="space-y-3">
              <h2 id="quote-title" className="font-semibold">Our quote</h2>
              <QuoteCard quote={quote} current />
              {quote.order && (
                <ButtonLink to={`/orders/${quote.order.id}`} variant="secondary" block>
                  View order {quote.order.number}
                </ButtonLink>
              )}
              {r.previousQuotes.length > 0 && (
                <details className="rounded-card bg-surface p-4">
                  <summary className="cursor-pointer text-sm font-medium">Earlier versions ({r.previousQuotes.length})</summary>
                  <div className="mt-3 space-y-3">
                    {r.previousQuotes.map((q) => (
                      <QuoteCard key={q.id} quote={q} />
                    ))}
                  </div>
                </details>
              )}
            </section>
          )}

          <section aria-labelledby="asked-title">
            <h2 id="asked-title" className="mb-3 font-semibold">What you asked for</h2>
            <ul className="divide-y divide-line rounded-card bg-surface">
              {r.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-3 p-4 text-sm">
                  <span>{l.description}</span>
                  <span className="shrink-0 tabular-nums text-muted">{l.quantity.toLocaleString('en-IN')} units</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted">
              Deliver to {r.pincode}
              {r.neededBy && ` · needed by ${formatDate(r.neededBy)}`}
            </p>
            {r.notes && <p className="mt-2 rounded-card bg-surface p-4 text-sm whitespace-pre-line">{r.notes}</p>}
          </section>
        </div>

        <aside className="mt-5 space-y-3 lg:mt-0">
          {canAccept && (
            <Button size="lg" block onClick={() => setAccepting(true)}>
              Accept and place order · {formatPaise(quote.totalMinor)}
            </Button>
          )}
          {(r.status === 'SUBMITTED' || r.status === 'QUOTED') && (
            <Button variant="secondary" block onClick={withdraw} loading={busy === 'cancel'}>
              Withdraw request
            </Button>
          )}
          <InlineError message={error} />
        </aside>
      </div>

      <Sheet
        open={accepting}
        onClose={() => setAccepting(false)}
        title="Where should we deliver?"
        footer={
          <Button size="lg" block disabled={!chosen} loading={busy === 'accept'} onClick={accept}>
            Place order at quoted price
          </Button>
        }
      >
        <p className="mb-3 text-sm text-muted">This quote is priced for delivery to {r.pincode}. GST is split by your delivery state.</p>
        {addresses.status === 'loading' && <Spinner label="Loading addresses" />}
        {addresses.status === 'error' && <ErrorState message={addresses.error} onRetry={addresses.reload} />}
        {addresses.status === 'success' && matching.length === 0 && (
          <EmptyState title={`No saved address in ${r.pincode}`} text="Add one, then come back to accept." action={<ButtonLink to="/addresses">Add an address</ButtonLink>} />
        )}
        <div className="space-y-2" role="radiogroup" aria-label="Delivery address">
          {matching.map((a) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={chosen === a.id}
              onClick={() => setAddressId(a.id)}
              className={cn('flex w-full gap-3 rounded-2xl border p-3 text-left text-sm', chosen === a.id ? 'border-ink' : 'border-line')}
            >
              <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden />
              <span className="flex-1">
                <span className="block font-semibold">{a.name}</span>
                <span className="text-muted">{a.line1}, {a.city} {a.pincode}</span>
              </span>
              {chosen === a.id && <Check className="size-5" aria-hidden />}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <InlineError message={error} />
        </div>
      </Sheet>
    </Page>
  );
}
