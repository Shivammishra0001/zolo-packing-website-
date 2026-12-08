import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, FlaskConical, MapPin, Plus } from 'lucide-react';
import { useCart } from '@/context/cart';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn, formatPaise } from '@/lib/format';
import type { Address, Order, Quote } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState, InlineError, Spinner } from '@/components/ui/Status';
import { AddressForm } from '@/components/sections/AddressForm';
import { TotalsCard } from '@/components/sections/TotalsCard';

/**
 * One idempotency key per checkout attempt, kept for the tab session: a double tap, a reload or a
 * dropped connection re-sends the same key and gets the same order back instead of a second one.
 */
function checkoutKey(reset = false) {
  const KEY = 'zp-checkout-key';
  let key = sessionStorage.getItem(KEY);
  if (!key || reset) {
    key = `chk-${crypto.randomUUID()}`;
    sessionStorage.setItem(KEY, key);
  }
  return key;
}

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { refresh: refreshCart } = useCart();
  const addresses = useQuery<{ items: Address[] }>('/addresses');
  const [addressId, setAddressId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // The quote is tagged with the address it was worked out for, so a stale one never shows.
  const [quoted, setQuoted] = useState<{ addressId: string; quote: Quote | null; error: string | null } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [paying, setPaying] = useState<'succeeded' | 'failed' | null>(null);

  const list = addresses.data?.items ?? [];
  const selected = addressId ?? list.find((a) => a.isDefault)?.id ?? list[0]?.id ?? null;

  // Re-quote whenever the delivery address changes: GST split and shipping depend on it.
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    api
      .post<Quote>('/checkout/quote', { addressId: selected })
      .then((q) => !cancelled && setQuoted({ addressId: selected, quote: q, error: null }))
      .catch((e: unknown) => !cancelled && setQuoted({ addressId: selected, quote: null, error: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [selected]);
  const current = quoted && quoted.addressId === selected ? quoted : null;
  const quote = current?.quote ?? null;
  const quoteError = current?.error ?? null;

  const placeOrder = async () => {
    if (!selected) return;
    setPlacing(true);
    setPlaceError(null);
    try {
      const placed = await api.post<Order>('/checkout/orders', { addressId: selected }, { 'Idempotency-Key': checkoutKey() });
      setOrder(placed);
      if (placed.status !== 'PENDING_PAYMENT') navigate(`/orders/${placed.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) checkoutKey(true); // stock changed: a fresh attempt
      setPlaceError(errorMessage(e));
    } finally {
      setPlacing(false);
    }
  };

  /** Sandbox only: the API signs a test payment event and runs it through the real webhook. */
  const simulatePayment = async (outcome: 'succeeded' | 'failed') => {
    if (!order?.paymentSession) return;
    setPaying(outcome);
    try {
      await api.post(`/payments/sandbox/${order.paymentSession.providerRef}/simulate`, { outcome });
      checkoutKey(true);
      await refreshCart();
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (e) {
      setPlaceError(errorMessage(e));
      setPaying(null);
    }
  };

  if (addresses.status === 'loading') return <Spinner label="Loading checkout" />;
  if (addresses.status === 'error') return <Page title="Checkout" back><ErrorState message={addresses.error} onRetry={addresses.reload} /></Page>;

  // Payment step.
  if (order?.paymentSession) {
    return (
      <Page title="Payment" back>
        <div className="mx-auto max-w-md space-y-4">
          <div className="rounded-card bg-surface p-5 text-center">
            <p className="text-sm text-muted">Order {order.number}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{formatPaise(order.totalMinor)}</p>
            {order.reservationExpiresAt && (
              <p className="mt-2 text-xs text-muted">
                Stock is held until {new Date(order.reservationExpiresAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.
              </p>
            )}
          </div>
          {order.paymentSession.sandbox ? (
            <div className="rounded-card border-2 border-dashed border-line p-5">
              <p className="flex items-center gap-2 font-semibold">
                <FlaskConical className="size-5" aria-hidden /> Test payment
              </p>
              <p className="mt-1 text-sm text-muted">
                No payment provider is connected yet, so no money moves. Choose an outcome to test the order flow.
              </p>
              <div className="mt-4 flex flex-col gap-2">
                <Button size="lg" onClick={() => simulatePayment('succeeded')} loading={paying === 'succeeded'} disabled={paying !== null}>
                  Simulate successful payment
                </Button>
                <Button variant="danger" onClick={() => simulatePayment('failed')} loading={paying === 'failed'} disabled={paying !== null}>
                  Simulate failed payment
                </Button>
              </div>
            </div>
          ) : (
            order.paymentSession.checkoutUrl && (
              <Button size="lg" block onClick={() => (window.location.href = order.paymentSession!.checkoutUrl!)}>
                Continue to payment
              </Button>
            )
          )}
          <InlineError message={placeError} />
        </div>
      </Page>
    );
  }

  return (
    <Page title="Checkout" back>
      <div className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-8">
        <div className="space-y-6">
          <section aria-labelledby="address-title">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="address-title" className="font-semibold">Deliver to</h2>
              <Button variant="ghost" size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="size-4" aria-hidden /> New address
              </Button>
            </div>
            {list.length === 0 ? (
              <div className="rounded-card bg-surface p-5">
                <p className="mb-4 text-sm text-muted">Add a delivery address to see GST, shipping and your total.</p>
                <AddressForm onSaved={(a) => { addresses.reload(); setAddressId(a.id); }} />
              </div>
            ) : (
              <ul className="space-y-2" role="radiogroup" aria-label="Delivery address">
                {list.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={a.id === selected}
                      onClick={() => setAddressId(a.id)}
                      className={cn('flex w-full gap-3 rounded-card border-2 bg-surface p-4 text-left', a.id === selected ? 'border-ink' : 'border-transparent')}
                    >
                      <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden />
                      <span className="flex-1 text-sm">
                        <span className="block font-semibold">{a.name}</span>
                        {a.line1}
                        {a.line2 && `, ${a.line2}`}, {a.city} {a.pincode}
                        <span className="block text-muted">{a.phone}</span>
                      </span>
                      {a.id === selected && <Check className="size-5 shrink-0" aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {quote && (
            <section aria-labelledby="items-title">
              <h2 id="items-title" className="mb-3 font-semibold">Items</h2>
              <ul className="divide-y divide-line rounded-card bg-surface">
                {quote.lines.map((l) => (
                  <li key={l.skuId} className="flex justify-between gap-3 p-4 text-sm">
                    <span>
                      <span className="block font-medium">{l.productName}</span>
                      <span className="text-muted">
                        {l.skuLabel} · {l.quantity.toLocaleString('en-IN')} × {formatPaise(l.unitPriceMinor)}
                      </span>
                    </span>
                    <span className="tabular-nums">{formatPaise(l.lineSubtotalMinor)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="mt-6 space-y-3 lg:mt-0">
          {selected && !quote && !quoteError && <Spinner label="Working out your total" />}
          {quoteError && <InlineError message={quoteError} />}
          {quote && <TotalsCard totals={quote} deliveryDays={quote.deliveryDays} />}
          <InlineError message={placeError} />
          <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-page/95 px-4 pt-3 pb-4 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
            <Button size="lg" block disabled={!quote} loading={placing} onClick={placeOrder}>
              {quote ? `Place order · ${formatPaise(quote.totalMinor)}` : 'Place order'}
            </Button>
          </div>
        </aside>
      </div>

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title="New address">
        <AddressForm onSaved={(a) => { setAddOpen(false); addresses.reload(); setAddressId(a.id); }} />
      </Sheet>
    </Page>
  );
}
