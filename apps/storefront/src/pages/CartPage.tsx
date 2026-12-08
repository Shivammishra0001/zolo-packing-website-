import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useCart } from '@/context/cart';
import { errorMessage } from '@/lib/api';
import { formatNumber, formatPaise } from '@/lib/format';
import type { CartLine } from '@/lib/types';
import { ButtonLink, IconButton } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { EmptyState, InlineError, Spinner } from '@/components/ui/Status';
import { ProductImage } from '@/components/sections/ProductCard';

function Line({ line }: { line: CartLine }) {
  const { setQuantity, remove } = useCart();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-card bg-surface p-3">
      <div className="flex gap-3">
        <Link to={`/products/${line.productSlug}`} className="shrink-0">
          <ProductImage src={line.image} alt="" className="size-20 rounded-2xl p-1.5" />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/products/${line.productSlug}`} className="line-clamp-2 text-sm font-semibold">
            {line.productName}
          </Link>
          <p className="text-xs text-muted">{line.skuLabel}</p>
          <p className="mt-1 text-sm">
            {formatPaise(line.unitPriceMinor)} <span className="text-xs text-muted">/unit</span>
          </p>
        </div>
        <IconButton aria-label={`Remove ${line.productName}`} onClick={() => run(() => remove(line.skuId))} disabled={busy} className="bg-surface-2">
          <Trash2 className="size-4" />
        </IconButton>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <QuantityStepper
          label={`Quantity of ${line.productName}`}
          value={line.quantity}
          min={line.moq}
          step={line.packSize}
          disabled={busy}
          onChange={(n) => n !== line.quantity && run(() => setQuantity(line.skuId, n))}
        />
        <span className="font-bold tabular-nums">{formatPaise(line.lineSubtotalMinor)}</span>
      </div>
      {line.problem && <p className="mt-2 text-sm text-error">{line.problem.message}</p>}
      {error && <p className="mt-2 text-sm text-error">{error}</p>}
      <p className="mt-1 text-xs text-muted">
        MOQ {formatNumber(line.moq)}
        {line.packSize > 1 && ` · packs of ${formatNumber(line.packSize)}`}
      </p>
    </li>
  );
}

export default function CartPage() {
  const { cart } = useCart();
  if (!cart) return <Spinner label="Loading cart" />;

  if (!cart.lines.length) {
    return (
      <Page title="Cart" back>
        <EmptyState title="Your cart is empty" text="Browse the catalogue to add packaging." action={<ButtonLink to="/shop">Start shopping</ButtonLink>} />
      </Page>
    );
  }

  return (
    <Page title="Cart" back>
      <div className="lg:grid lg:grid-cols-[1fr_360px] lg:gap-8">
        <ul className="space-y-3">
          {cart.lines.map((line) => (
            <Line key={line.skuId} line={line} />
          ))}
        </ul>
        <div className="mt-4 lg:mt-0">
          <div className="rounded-card bg-surface p-4">
            <div className="flex justify-between text-sm">
              <span className="text-muted">Items ({cart.itemCount})</span>
              <span className="tabular-nums">{formatPaise(cart.subtotalMinor)}</span>
            </div>
            <p className="mt-2 text-xs text-muted">GST and shipping are worked out at checkout from your delivery address.</p>
          </div>
          {!cart.canCheckout && <div className="mt-3"><InlineError message="Fix the items marked above to continue." /></div>}
          <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-page/95 px-4 pt-3 pb-4 backdrop-blur lg:static lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0">
            <ButtonLink to="/checkout" size="lg" block aria-disabled={!cart.canCheckout} className={cart.canCheckout ? '' : 'pointer-events-none opacity-50'}>
              Checkout · {formatPaise(cart.subtotalMinor)}
            </ButtonLink>
          </div>
        </div>
      </div>
    </Page>
  );
}
