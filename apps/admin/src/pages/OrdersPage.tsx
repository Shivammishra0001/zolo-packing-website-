import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { formatDateTime, formatPaise, ORDER_STATUS_LABEL } from '@/lib/format';
import type { OrderRow, OrderStatus } from '@/lib/types';
import { usePaged } from '@/hooks/usePaged';
import { inputClass } from '@/components/ui/Field';
import { OrderBadge, PageHeader, Pill, Table } from '@/components/ui/Kit';
import { LoadMore } from '@/components/ui/LoadMore';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';

const FILTERS: (OrderStatus | '')[] = ['', 'CONFIRMED', 'PACKED', 'SHIPPED', 'PENDING_PAYMENT', 'DELIVERED', 'CANCELLED'];

export default function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const q = params.get('q') ?? '';
  const [draft, setDraft] = useState(q);
  const query = new URLSearchParams({ limit: '30' });
  if (status) query.set('status', status);
  if (q) query.set('q', q);
  const orders = usePaged<OrderRow>(`/admin/orders?${query}`);

  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    setParams(p, { replace: true });
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    set({ q: draft.trim() });
  };

  return (
    <>
      <PageHeader title="Orders" subtitle="Newest first. Payment status changes only through the payment provider." />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form onSubmit={search} role="search" className="relative lg:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input aria-label="Search orders" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Order number, name or email" className={`${inputClass} pl-10`} />
        </form>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by status">
          {FILTERS.map((s) => (
            <button
              key={s || 'all'}
              type="button"
              aria-pressed={status === s}
              onClick={() => set({ status: s })}
              className={`h-9 shrink-0 rounded-full px-3 text-sm font-medium ${status === s ? 'bg-ink text-page' : 'bg-surface hover:bg-surface-2'}`}
            >
              {s ? ORDER_STATUS_LABEL[s] : 'All'}
            </button>
          ))}
        </div>
      </div>

      {orders.status === 'loading' && !orders.data ? (
        <Spinner label="Loading orders" />
      ) : orders.status === 'error' ? (
        <ErrorState message={orders.error} onRetry={orders.reload} />
      ) : (
        <>
          <Table head={['Order', 'Customer', 'Status', 'Items', 'Total', 'Placed']} empty={orders.items.length === 0 && <EmptyState title="No orders match" />}>
            {orders.items.map((o) => (
              <tr key={o.id} className="hover:bg-surface-2">
                <td className="px-4 py-3 font-semibold">
                  <Link to={`/orders/${o.id}`} className="hover:underline">{o.number}</Link>
                  {o.fromQuote && <span className="ml-2"><Pill>Quote</Pill></span>}
                </td>
                <td className="px-4 py-3">
                  {o.user.name}
                  {o.user.accountType === 'BUSINESS' && <span className="ml-2 text-xs text-muted">Business</span>}
                </td>
                <td className="px-4 py-3"><OrderBadge status={o.status} /></td>
                <td className="px-4 py-3 tabular-nums">{o.itemCount}</td>
                <td className="px-4 py-3 font-semibold tabular-nums">{formatPaise(o.totalMinor)}</td>
                <td className="px-4 py-3 text-muted">{formatDateTime(o.placedAt)}</td>
              </tr>
            ))}
          </Table>
          <LoadMore hasMore={orders.hasMore} loading={orders.loadingMore} error={orders.moreError} onClick={orders.loadMore} />
        </>
      )}
    </>
  );
}
