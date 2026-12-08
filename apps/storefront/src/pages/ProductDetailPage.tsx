import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Check, Heart } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { useCart } from '@/context/cart';
import { api, errorMessage } from '@/lib/api';
import { cn, formatNumber, formatPaise } from '@/lib/format';
import type { ProductDetail, Sku } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button, IconButton } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { QuantityStepper } from '@/components/ui/QuantityStepper';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';
import { ProductImage } from '@/components/sections/ProductCard';

/** Same rule as the server: the highest tier reached, else the base price. The server re-prices anyway. */
function unitPriceFor(sku: Sku, quantity: number) {
  let price = sku.basePriceMinor;
  let best = 0;
  for (const t of sku.tiers) if (t.minQty <= quantity && t.minQty >= best) [best, price] = [t.minQty, t.unitPriceMinor];
  return price;
}

function specRows(product: ProductDetail, sku: Sku): [string, string][] {
  const rows: [string, string | null][] = [
    ['SKU', sku.code],
    ['Material', product.material],
    ['Size', sku.dimensionsMm ? `${[sku.dimensionsMm.length, sku.dimensionsMm.width, sku.dimensionsMm.height].filter(Boolean).join(' × ')} mm` : null],
    ['Ply', sku.ply ? `${sku.ply} ply` : null],
    ['GSM', sku.gsm ? String(sku.gsm) : null],
    ['Colour', sku.color],
    ['Minimum order', `${formatNumber(sku.moq)} units`],
    ['Sold in packs of', sku.packSize > 1 ? `${formatNumber(sku.packSize)} units` : null],
    ['GST', `${sku.gstRateBps / 100}%`],
  ];
  return rows.filter((r): r is [string, string] => Boolean(r[1]));
}

export default function ProductDetailPage() {
  const { slug } = useParams();
  const product = useQuery<ProductDetail>(`/products/${slug}`);

  if (product.status === 'loading') return <Spinner label="Loading product" />;
  if (product.status === 'error') {
    return (
      <Page back>
        {product.error.includes('not found') ? (
          <EmptyState title="This product isn't available" text="It may have been removed from the catalogue." />
        ) : (
          <ErrorState message={product.error} onRetry={product.reload} />
        )}
      </Page>
    );
  }
  if (!product.data) return null;
  return <ProductView key={product.data.id} product={product.data} />;
}

function ProductView({ product }: { product: ProductDetail }) {
  const { user } = useAuth();
  const { setQuantity } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const firstInStock = product.skus.find((s) => s.available >= s.moq) ?? product.skus[0];
  const [skuId, setSkuId] = useState(firstInStock?.id);
  const sku = product.skus.find((s) => s.id === skuId) ?? firstInStock;
  const [quantity, setQty] = useState(sku?.moq ?? 1);
  const [image, setImage] = useState(0);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const saved = useQuery<{ items: { id: string }[] }>(user ? '/wishlist' : null);
  const [wishOverride, setWishlisted] = useState<boolean | null>(null);
  const wishlisted = wishOverride ?? Boolean(saved.data?.items.some((i) => i.id === product.id));

  if (!sku) return <Page back><EmptyState title="No options available" /></Page>;

  const unit = unitPriceFor(sku, quantity);
  const inStock = sku.available >= sku.moq;
  const nextTier = sku.tiers.find((t) => t.minQty > quantity);

  const chooseSku = (next: Sku) => {
    setSkuId(next.id);
    setQty(next.moq);
    setError(null);
    setAdded(false);
  };

  const requireSignIn = () => navigate(`/login?next=${encodeURIComponent(location.pathname)}`);

  const addToCart = async (thenCheckout: boolean) => {
    if (!user) return requireSignIn();
    setAdding(true);
    setError(null);
    try {
      await setQuantity(sku.id, quantity);
      if (thenCheckout) navigate('/cart');
      else setAdded(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setAdding(false);
    }
  };

  const toggleWishlist = async () => {
    if (!user) return requireSignIn();
    try {
      if (wishlisted) await api.delete(`/wishlist/${product.id}`);
      else await api.put(`/wishlist/${product.id}`);
      setWishlisted(!wishlisted);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Page back className="lg:pb-16" actions={
      <IconButton aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'} aria-pressed={wishlisted} onClick={toggleWishlist}>
        <Heart className={cn('size-5', wishlisted && 'fill-current')} />
      </IconButton>
    }>
      <div className="lg:grid lg:grid-cols-2 lg:gap-10">
        <div>
          <ProductImage src={product.images[image] ?? null} alt={product.name} className="aspect-square w-full rounded-card p-6" />
          {product.images.length > 1 && (
            <div className="mt-3 flex gap-2">
              {product.images.map((src, i) => (
                <button key={src} onClick={() => setImage(i)} aria-label={`Image ${i + 1}`} aria-current={i === image} className={cn('size-16 overflow-hidden rounded-xl border-2', i === image ? 'border-ink' : 'border-transparent')}>
                  <ProductImage src={src} alt="" className="size-full p-1" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-5 lg:mt-0">
          {product.category && <p className="text-sm text-muted">{product.category.name}</p>}
          <h1 className="mt-1 text-2xl font-bold leading-tight">{product.name}</h1>
          <p className="mt-3 text-xl font-bold">
            {formatPaise(unit)} <span className="text-sm font-normal text-muted">/unit, excl. GST</span>
          </p>
          <p className={cn('mt-1 text-sm font-medium', inStock ? 'text-success' : 'text-error')}>
            {inStock ? `${formatNumber(sku.available)} units in stock` : 'Out of stock'}
          </p>

          {product.skus.length > 1 && (
            <fieldset className="mt-5">
              <legend className="mb-2 text-sm font-semibold">Size / option</legend>
              <div className="flex flex-wrap gap-2">
                {product.skus.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => chooseSku(s)}
                    aria-pressed={s.id === sku.id}
                    className={cn(
                      'min-h-11 rounded-2xl border px-4 py-2 text-left text-sm',
                      s.id === sku.id ? 'border-ink bg-surface font-semibold' : 'border-line bg-surface text-ink',
                      s.available < s.moq && 'opacity-60',
                    )}
                  >
                    {s.label}
                    {s.available < s.moq && <span className="block text-xs text-muted">Out of stock</span>}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {sku.tiers.length > 0 && (
            <div className="mt-5">
              <h2 className="mb-2 text-sm font-semibold">Bulk pricing</h2>
              <table className="w-full overflow-hidden rounded-2xl bg-surface text-sm">
                <thead className="sr-only">
                  <tr>
                    <th>Quantity</th>
                    <th>Unit price</th>
                  </tr>
                </thead>
                <tbody>
                  {[{ minQty: sku.moq, unitPriceMinor: sku.basePriceMinor }, ...sku.tiers].map((t, i, all) => {
                    const upTo = all[i + 1] ? `–${formatNumber(all[i + 1].minQty - 1)}` : '+';
                    const active = unit === t.unitPriceMinor;
                    return (
                      <tr key={t.minQty} className={cn('border-b border-line last:border-0', active && 'bg-accent text-on-accent font-semibold')}>
                        <td className="px-4 py-2.5">
                          {formatNumber(t.minQty)}
                          {upTo} units
                        </td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatPaise(t.unitPriceMinor)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {nextTier && (
                <p className="mt-2 text-sm text-muted">
                  Order {formatNumber(nextTier.minQty)}+ to pay {formatPaise(nextTier.unitPriceMinor)} per unit.
                </p>
              )}
            </div>
          )}

          <div className="mt-5 flex items-center justify-between gap-4">
            <QuantityStepper label="Quantity" value={quantity} min={sku.moq} step={sku.packSize} max={sku.available >= sku.moq ? sku.available : undefined} onChange={(n) => { setQty(n); setAdded(false); }} disabled={!inStock} />
            <p className="text-right text-sm">
              <span className="block text-muted">Subtotal</span>
              <span className="text-lg font-bold tabular-nums">{formatPaise(unit * quantity)}</span>
            </p>
          </div>
          <p className="mt-2 text-xs text-muted">
            Minimum {formatNumber(sku.moq)} units{sku.packSize > 1 && `, in packs of ${formatNumber(sku.packSize)}`}.
          </p>
          <p className="mt-3 text-sm">
            Need more, a custom size or printing?{' '}
            <Link to={`/quotes/new?product=${product.slug}&sku=${sku.id}`} className="font-semibold underline underline-offset-4">
              Request a bulk quote
            </Link>
          </p>

          {product.description && <p className="mt-5 text-sm leading-relaxed text-muted">{product.description}</p>}

          <dl className="mt-5 divide-y divide-line rounded-card bg-surface text-sm">
            {specRows(product, sku).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4 px-4 py-3">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4">
            <InlineError message={error} />
            {added && (
              <p role="status" className="flex items-center gap-2 rounded-2xl bg-surface px-4 py-3 text-sm font-medium">
                <Check className="size-4 text-success" aria-hidden /> Added to your cart
              </p>
            )}
          </div>

          {/* Sticky action bar on phones; inline on desktop. */}
          <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-page/95 px-4 pt-3 pb-4 backdrop-blur lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
            <div className="mx-auto flex max-w-6xl gap-3">
              <Button variant="secondary" size="lg" className="flex-1" onClick={() => addToCart(false)} disabled={!inStock} loading={adding}>
                Add to cart
              </Button>
              <Button size="lg" className="flex-1" onClick={() => addToCart(true)} disabled={!inStock || adding}>
                Buy now
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Page>
  );
}
