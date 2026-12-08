import { ArrowRight } from 'lucide-react'
import { useProducts } from '@/hooks/useProducts'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { SectionHeading } from '@/components/ui/SectionHeading'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StatusMessage'
import { ProductGrid } from './ProductGrid'

/** Latest live products from the catalog API. */
export function FeaturedProducts() {
  const { status, data, error, retry } = useProducts({ limit: 8 })

  return (
    <section className="bg-ink-50 py-20">
      <Container>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading eyebrow="Catalog" title="Latest products" />
          <ButtonLink to="/products" variant="secondary">
            View all <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        </div>
        <div className="mt-10">
          {status === 'loading' && <LoadingState label="Loading products…" />}
          {status === 'error' && <ErrorState message={error} onRetry={retry} />}
          {status === 'success' &&
            (data.products.length ? <ProductGrid products={data.products} /> : <EmptyState message="No products are live yet." />)}
        </div>
      </Container>
    </section>
  )
}
