import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { formatDate, formatNumber, formatPaise, imageSrc } from '@/lib/format';
import type { ProductRow, ProductStatus } from '@/lib/types';
import { usePaged } from '@/hooks/usePaged';
import { ButtonLink } from '@/components/ui/Button';
import { inputClass } from '@/components/ui/Field';
import { PageHeader, Pill, Table } from '@/components/ui/Kit';
import { LoadMore } from '@/components/ui/LoadMore';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';

const STATUS_LABEL: Record<ProductStatus, string> = { DRAFT: 'Draft', ACTIVE: 'Live', ARCHIVED: 'Archived' };

export default function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const q = params.get('q') ?? '';
  const [draft, setDraft] = useState(q);
  const query = new URLSearchParams({ limit: '30' });
  if (status) query.set('status', status);
  if (q) query.set('q', q);
  const products = usePaged<ProductRow>(`/admin/products?${query}`);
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
      <PageHeader
        title="Products & stock"
        subtitle="Recently changed first. Only live products with an active size appear in the shop."
        actions={<ButtonLink to="/products/new"><Plus className="size-4" aria-hidden /> New product</ButtonLink>}
      />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form onSubmit={search} role="search" className="relative lg:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input aria-label="Search products" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Name, slug or SKU code" className={`${inputClass} pl-10`} />
        </form>
        <div className="flex gap-2" role="group" aria-label="Filter by status">
          {(['', 'ACTIVE', 'DRAFT', 'ARCHIVED'] as const).map((s) => (
            <button key={s || 'all'} type="button" aria-pressed={status === s} onClick={() => set({ status: s })} className={`h-9 rounded-full px-3 text-sm font-medium ${status === s ? 'bg-ink text-page' : 'bg-surface hover:bg-surface-2'}`}>
              {s ? STATUS_LABEL[s] : 'All'}
            </button>
          ))}
        </div>
      </div>
      {products.status === 'loading' && !products.data ? (
        <Spinner label="Loading products" />
      ) : products.status === 'error' ? (
        <ErrorState message={products.error} onRetry={products.reload} />
      ) : (
        <>
          <Table head={['Product', 'Status', 'Sizes', 'From', 'On hand', 'Reserved', 'Updated']} empty={products.items.length === 0 && <EmptyState title="No products match" />}>
            {products.items.map((p) => (
              <tr key={p.id} className="hover:bg-surface-2">
                <td className="px-4 py-3">
                  <Link to={`/products/${p.id}`} className="flex items-center gap-3 font-semibold hover:underline">
                    {p.image ? <img src={imageSrc(p.image) ?? undefined} alt="" className="size-10 rounded-xl bg-white object-contain" /> : <span className="size-10 rounded-xl bg-surface-2" />}
                    <span>
                      {p.name}
                      {p.category && <span className="block text-xs font-normal text-muted">{p.category.name}</span>}
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3"><Pill tone={p.status === 'ACTIVE' ? 'accent' : 'neutral'}>{STATUS_LABEL[p.status]}</Pill></td>
                <td className="px-4 py-3 tabular-nums">{p.activeSkuCount}/{p.skuCount}</td>
                <td className="px-4 py-3 tabular-nums">{p.priceFromMinor !== null ? formatPaise(p.priceFromMinor) : '—'}</td>
                <td className="px-4 py-3 tabular-nums">{formatNumber(p.onHand)}</td>
                <td className="px-4 py-3 tabular-nums">{formatNumber(p.reserved)}</td>
                <td className="px-4 py-3 text-muted">{formatDate(p.updatedAt)}</td>
              </tr>
            ))}
          </Table>
          <LoadMore hasMore={products.hasMore} loading={products.loadingMore} error={products.moreError} onClick={products.loadMore} />
        </>
      )}
    </>
  );
}
