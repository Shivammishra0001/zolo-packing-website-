import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useCategories, useProducts } from '@/hooks/useProducts'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StatusMessage'
import { ProductGrid } from '@/components/sections/ProductGrid'

const PAGE_SIZE = 24

export default function ProductsPage() {
  // Filters live in the URL so a filtered list can be shared or bookmarked.
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const categoryId = params.get('category') ?? ''
  const page = Math.max(Number(params.get('page')) || 1, 1)

  const [draft, setDraft] = useState(search)
  const categories = useCategories()
  const products = useProducts({ search, categoryId, page, limit: PAGE_SIZE })

  const update = (next: Record<string, string>) => {
    const merged = new URLSearchParams(params)
    Object.entries(next).forEach(([key, value]) => (value ? merged.set(key, value) : merged.delete(key)))
    if (!('page' in next)) merged.delete('page')
    setParams(merged)
  }

  const onSearch = (event: FormEvent) => {
    event.preventDefault()
    update({ q: draft.trim() })
  }

  return (
    <>
      <PageHeader title="Products" text="Browse live packaging from the Zolo catalog. Prices are per unit, before tax.">
        <form onSubmit={onSearch} role="search" className="mt-8 flex max-w-xl gap-2">
          <label htmlFor="product-search" className="sr-only">
            Search products
          </label>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              id="product-search"
              type="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Search boxes, mailers, tape…"
              className="h-12 w-full rounded-full border border-ink-200 bg-white pr-4 pl-12 outline-none focus:border-brand-500"
            />
          </div>
          <Button type="submit" size="lg">
            Search
          </Button>
        </form>
      </PageHeader>

      <Container className="py-10">
        {categories.status === 'success' && categories.data.tree.length > 0 && (
          <div className="mb-8 flex flex-wrap gap-2" aria-label="Filter by category">
            <CategoryChip active={!categoryId} onClick={() => update({ category: '' })}>
              All
            </CategoryChip>
            {categories.data.tree.map((c) => (
              <CategoryChip key={c.id} active={categoryId === c.id} onClick={() => update({ category: c.id })}>
                {c.name}
              </CategoryChip>
            ))}
          </div>
        )}

        {products.status === 'loading' && <LoadingState label="Loading products…" />}
        {products.status === 'error' && <ErrorState message={products.error} onRetry={products.retry} />}
        {products.status === 'success' && (
          <>
            <p className="mb-6 text-sm text-ink-500">
              {products.data.total.toLocaleString('en-IN')} product{products.data.total === 1 ? '' : 's'}
              {search && <> matching “{search}”</>}
            </p>
            {products.data.products.length ? (
              <ProductGrid products={products.data.products} />
            ) : (
              <EmptyState message="No products match these filters." />
            )}
            {(products.data.pages ?? 1) > 1 && (
              <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-4">
                <Button variant="secondary" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
                  Previous
                </Button>
                <span className="text-sm text-ink-600">
                  Page {page} of {products.data.pages}
                </span>
                <Button
                  variant="secondary"
                  disabled={page >= (products.data.pages ?? 1)}
                  onClick={() => update({ page: String(page + 1) })}
                >
                  Next
                </Button>
              </nav>
            )}
          </>
        )}
      </Container>
    </>
  )
}

function CategoryChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-full border px-4 py-2 text-sm font-medium transition-colors',
        active ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-200 bg-white text-ink-700 hover:border-ink-300',
      )}
    >
      {children}
    </button>
  )
}
