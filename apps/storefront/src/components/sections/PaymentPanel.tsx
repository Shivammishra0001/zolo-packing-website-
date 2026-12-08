import { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatPaise } from '@/lib/format';
import type { Order } from '@/lib/types';
import { Button } from '@/components/ui/Button';
import { InlineError } from '@/components/ui/Status';

/**
 * Pays for an order awaiting payment. With the sandbox provider no money moves: the API signs a test
 * event and runs it through the real webhook, so the order flow can be tested end to end.
 */
export function PaymentPanel({ order, onDone }: { order: Order; onDone: (outcome: 'succeeded' | 'failed') => void | Promise<void> }) {
  const [paying, setPaying] = useState<'succeeded' | 'failed' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const session = order.paymentSession;
  if (!session) return null;

  const simulate = async (outcome: 'succeeded' | 'failed') => {
    setPaying(outcome);
    setError(null);
    try {
      await api.post(`/payments/sandbox/${session.providerRef}/simulate`, { outcome });
      await onDone(outcome);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPaying(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-card bg-surface p-5 text-center">
        <p className="text-sm text-muted">Order {order.number}</p>
        <p className="mt-1 text-2xl font-bold tabular-nums">{formatPaise(order.totalMinor)}</p>
        {order.reservationExpiresAt && (
          <p className="mt-2 text-xs text-muted">
            Stock is held until {new Date(order.reservationExpiresAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.
          </p>
        )}
      </div>
      {session.sandbox ? (
        <div className="rounded-card border-2 border-dashed border-line p-5">
          <p className="flex items-center gap-2 font-semibold">
            <FlaskConical className="size-5" aria-hidden /> Test payment
          </p>
          <p className="mt-1 text-sm text-muted">No payment provider is connected yet, so no money moves. Choose an outcome to test the order flow.</p>
          <div className="mt-4 flex flex-col gap-2">
            <Button size="lg" onClick={() => simulate('succeeded')} loading={paying === 'succeeded'} disabled={paying !== null}>
              Simulate successful payment
            </Button>
            <Button variant="danger" onClick={() => simulate('failed')} loading={paying === 'failed'} disabled={paying !== null}>
              Simulate failed payment
            </Button>
          </div>
        </div>
      ) : (
        session.checkoutUrl && (
          <Button size="lg" block onClick={() => (window.location.href = session.checkoutUrl!)}>
            Continue to payment
          </Button>
        )
      )}
      <InlineError message={error} />
    </div>
  );
}
