import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatPaise } from '@/lib/format';
import type { OrderSummary, Page as PageOf } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';
import { ProductImage } from '@/components/sections/ProductCard';
import { OrderStatusBadge } from '@/components/sections/OrderStatusBadge';

export default function OrdersPage() {
  const first = useQuery<PageOf<OrderSummary>>('/orders?limit=20');
  const [more, setMore] = useState<OrderSummary[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const next = cursor === undefined ? first.data?.nextCursor : cursor;

  const loadMore = async () => {
    if (!next) return;
    setLoading(true);
    try {
      const page = await api.get<PageOf<OrderSummary>>(`/orders?limit=20&cursor=${encodeURIComponent(next)}`);
      setMore((m) => [...m, ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  if (first.status === 'loading') return <Spinner label="Loading orders" />;
  if (first.status === 'error') return <Page title="Orders"><ErrorState message={first.error} onRetry={first.reload} /></Page>;
  const orders = [...(first.data?.items ?? []), ...more];

  return (
    <Page title="Orders">
      {orders.length === 0 ? (
        <EmptyState title="No orders yet" text="Orders you place on the web or in the app show up here." action={<ButtonLink to="/shop">Start shopping</ButtonLink>} />
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link to={`/orders/${o.id}`} className="flex items-center gap-3 rounded-card bg-surface p-3 hover:shadow-md">
                <ProductImage src={o.items[0]?.image ?? null} alt="" className="size-16 shrink-0 rounded-2xl p-1" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{o.number}</span>
                    <OrderStatusBadge status={o.status} />
                  </div>
                  <p className="mt-0.5 truncate text-sm text-muted">
                    {o.items.map((i) => i.productName).join(', ')}
                    {o.itemCount > o.items.length && ` +${o.itemCount - o.items.length} more`}
                  </p>
                  <p className="mt-0.5 text-sm">
                    <span className="font-semibold tabular-nums">{formatPaise(o.totalMinor)}</span>
                    <span className="text-muted"> · {formatDate(o.placedAt)}</span>
                  </p>
                </div>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {error && <ErrorState message={error} onRetry={loadMore} />}
      {next && !error && (
        <div className="mt-6 flex justify-center">
          <Button variant="secondary" onClick={loadMore} loading={loading}>
            Load more
          </Button>
        </div>
      )}
    </Page>
  );
}
