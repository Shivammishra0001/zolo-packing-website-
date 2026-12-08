import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useQuery } from '@/hooks/useQuery';
import type { Category, ProductListItem, ProductPage } from '@/lib/types';
import { Button, IconButton } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Page } from '@/components/ui/Page';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/ui/Status';
import { ProductGrid } from '@/components/sections/ProductCard';

const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'name', label: 'Name' },
];
const PRICE_BANDS = [
  { label: 'Under ₹10', max: 1000 },
  { label: '₹10 – ₹25', min: 1000, max: 2500 },
  { label: '₹25 – ₹50', min: 2500, max: 5000 },
  { label: 'Over ₹50', min: 5000 },
];

type Filters = { category: string; sort: string; minPrice: string; maxPrice: string };

function Filters({ categories, value, onChange }: { categories: Category[]; value: Filters; onChange: (f: Filters) => void }) {
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Category</legend>
        <div className="flex flex-wrap gap-2">
          <Chip active={!value.category} onClick={() => onChange({ ...value, category: '' })} className="border border-line">
            All
          </Chip>
          {categories.map((c) => (
            <Chip key={c.slug} active={value.category === c.slug} onClick={() => onChange({ ...value, category: c.slug })} className="border border-line">
              {c.name}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Unit price</legend>
        <div className="flex flex-wrap gap-2">
          {PRICE_BANDS.map((b) => {
            const active = value.minPrice === String(b.min ?? '') && value.maxPrice === String(b.max ?? '');
            return (
              <Chip
                key={b.label}
                active={active}
                className="border border-line"
                onClick={() => onChange({ ...value, minPrice: active ? '' : String(b.min ?? ''), maxPrice: active ? '' : String(b.max ?? '') })}
              >
                {b.label}
              </Chip>
            );
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Sort by</legend>
        <div className="flex flex-wrap gap-2">
          {SORTS.map((s) => (
            <Chip key={s.value} active={value.sort === s.value} onClick={() => onChange({ ...value, sort: s.value })} className="border border-line">
              {s.label}
            </Chip>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export default function ShopPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const applied: Filters = {
    category: params.get('category') ?? '',
    sort: params.get('sort') ?? 'newest',
    minPrice: params.get('minPrice') ?? '',
    maxPrice: params.get('maxPrice') ?? '',
  };
  const [draftQuery, setDraftQuery] = useState(q);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState(applied);
  const categories = useQuery<{ items: Category[] }>('/categories');

  const query = new URLSearchParams({ limit: '20', sort: applied.sort });
  if (q) query.set('q', q);
  if (applied.category) query.set('category', applied.category);
  if (applied.minPrice) query.set('minPrice', applied.minPrice);
  if (applied.maxPrice) query.set('maxPrice', applied.maxPrice);
  const firstPage = useQuery<ProductPage>(`/products?${query}`);

  // Extra pages from "Load more" (cursor pagination), reset whenever the filters change.
  const [more, setMore] = useState<{ items: ProductListItem[]; cursor: string | null; for: string }>({ items: [], cursor: null, for: '' });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const filtersKey = query.toString();
  const extra = more.for === filtersKey ? more.items : [];
  const cursor = more.for === filtersKey ? more.cursor : (firstPage.data?.nextCursor ?? null);

  // Keep the search box in step when the URL query changes (back button, links).
  const [syncedQuery, setSyncedQuery] = useState(q);
  if (syncedQuery !== q) {
    setSyncedQuery(q);
    setDraftQuery(q);
  }

  const apply = (next: Partial<Filters> & { q?: string }) => {
    const p = new URLSearchParams();
    const merged = { ...applied, q, ...next };
    Object.entries(merged).forEach(([k, v]) => v && !(k === 'sort' && v === 'newest') && p.set(k, v));
    setParams(p);
  };

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await api.get<ProductPage>(`/products?${query}&cursor=${encodeURIComponent(cursor)}`);
      setMore({ items: [...extra, ...page.items], cursor: page.nextCursor, for: filtersKey });
    } catch (e) {
      setMoreError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    apply({ q: draftQuery.trim() });
  };
  const activeFilters = [applied.category, applied.minPrice || applied.maxPrice, applied.sort !== 'newest'].filter(Boolean).length;
  const items = [...(firstPage.data?.items ?? []), ...extra];

  return (
    <Page title="Shop">
      <div className="flex gap-2">
        <form onSubmit={onSearch} role="search" className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="shop-search" className="sr-only">
            Search products
          </label>
          <input
            id="shop-search"
            type="search"
            value={draftQuery}
            onChange={(e) => setDraftQuery(e.target.value)}
            placeholder="Search by name or SKU"
            className="h-12 w-full rounded-full bg-surface pr-4 pl-12 outline-none placeholder:text-muted focus:ring-2 focus:ring-ink"
          />
        </form>
        <IconButton
          aria-label={activeFilters ? `Filters, ${activeFilters} active` : 'Filters'}
          onClick={() => {
            setDraft(applied);
            setSheetOpen(true);
          }}
          className="size-12 lg:hidden"
        >
          <SlidersHorizontal className="size-5" />
          {activeFilters > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex size-5 items-center justify-center rounded-full bg-accent text-xs font-bold text-on-accent">
              {activeFilters}
            </span>
          )}
        </IconButton>
      </div>

      <div className="mt-5 lg:grid lg:grid-cols-[240px_1fr] lg:gap-8">
        <aside className="hidden lg:block" aria-label="Filters">
          {categories.data && <Filters categories={categories.data.items} value={applied} onChange={(f) => apply(f)} />}
        </aside>

        <div>
          {firstPage.data && (
            <p className="mb-3 text-sm text-muted" aria-live="polite">
              {firstPage.data.total} result{firstPage.data.total === 1 ? '' : 's'}
              {q && <> for “{q}”</>}
            </p>
          )}
          {firstPage.status === 'error' && <ErrorState message={firstPage.error} onRetry={firstPage.reload} />}
          {firstPage.status === 'loading' && !firstPage.data && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 6 }, (_, i) => (
                <SkeletonCard key={i} />
              ))}
            </div>
          )}
          {firstPage.data &&
            (items.length ? (
              <ProductGrid products={items} />
            ) : (
              <EmptyState
                title="No packaging matches"
                text="Try another search or clear the filters."
                action={
                  <Button variant="secondary" onClick={() => setParams(new URLSearchParams())}>
                    Clear all
                  </Button>
                }
              />
            ))}
          {moreError && <ErrorState message={moreError} onRetry={loadMore} />}
          {cursor && !moreError && (
            <div className="mt-6 flex justify-center">
              <Button variant="secondary" onClick={loadMore} loading={loadingMore}>
                Load more
              </Button>
            </div>
          )}
        </div>
      </div>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filters"
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setDraft({ category: '', sort: 'newest', minPrice: '', maxPrice: '' })}>
              Reset
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                apply(draft);
                setSheetOpen(false);
              }}
            >
              Apply
            </Button>
          </div>
        }
      >
        {categories.data && <Filters categories={categories.data.items} value={draft} onChange={setDraft} />}
      </Sheet>
    </Page>
  );
}
