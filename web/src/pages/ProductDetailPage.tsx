import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Check, MessageCircle } from 'lucide-react'
import { useProduct } from '@/hooks/useProducts'
import { site } from '@/data/site'
import { ButtonLink } from '@/components/ui/Button'
import { Container } from '@/components/ui/Container'
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/StatusMessage'
import { priceLabel, productImage } from '@/lib/product'

export default function ProductDetailPage() {
  const { slug } = useParams()
  const { status, error, retry, product } = useProduct(slug)

  if (status === 'loading') return <LoadingState label="Loading product…" />
  if (status === 'error') return <ErrorState message={error} onRetry={retry} />
  if (!product) {
    return (
      <Container>
        <EmptyState message="This product is not available." />
        <div className="-mt-12 pb-20 text-center">
          <ButtonLink to="/products" variant="secondary">
            Back to products
          </ButtonLink>
        </div>
      </Container>
    )
  }

  const image = productImage(product)
  const specs = [
    ['Material', product.material],
    ['Size', product.sizeLabel],
    ['Colour', product.color],
    ['GSM', product.gsm ? String(product.gsm) : null],
    ['Thickness', product.thickness],
    ['Printing', product.printing],
    ['Finishing', product.finishing],
  ].filter((row): row is [string, string] => Boolean(row[1]))

  const enquiry = encodeURIComponent(`Hi Zolo Packing, I'd like a quote for ${product.name} (${product.id}).`)

  return (
    <Container className="py-10">
      <Link to="/products" className="inline-flex items-center gap-2 text-sm font-medium text-ink-600 hover:text-ink-900">
        <ArrowLeft className="size-4" aria-hidden /> All products
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <div className="flex aspect-square items-center justify-center rounded-3xl bg-ink-50">
          {image ? (
            <img src={image} alt={product.name} className="size-full object-contain p-8" />
          ) : (
            <span className="text-9xl" aria-hidden>
              {product.imageEmoji || '📦'}
            </span>
          )}
        </div>

        <div>
          <p className="text-sm font-medium text-brand-600">
            {product.category}
            {product.subcategory && product.subcategory !== 'General' && <> · {product.subcategory}</>}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink-900 sm:text-4xl">{product.name}</h1>
          <p className="mt-4 text-2xl font-semibold text-ink-900">{priceLabel(product)}</p>
          <p className="mt-1 text-sm text-ink-500">Minimum order: {product.moq.toLocaleString('en-IN')} units</p>

          {product.description && <p className="mt-6 whitespace-pre-line text-ink-700">{product.description}</p>}

          {product.customizable && (
            <p className="mt-6 flex items-center gap-2 text-sm font-medium text-eco-700">
              <Check className="size-4" aria-hidden /> Available with your custom branding
            </p>
          )}

          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink to={`/contact?product=${encodeURIComponent(product.name)}`} size="lg">
              Request a quote
            </ButtonLink>
            <a
              href={`${site.whatsappHref}?text=${enquiry}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-ink-200 px-7 font-semibold text-ink-800 hover:bg-ink-50"
            >
              <MessageCircle className="size-5" aria-hidden /> WhatsApp
            </a>
          </div>

          {specs.length > 0 && (
            <dl className="mt-10 divide-y divide-ink-100 rounded-2xl border border-ink-100">
              {specs.map(([label, value]) => (
                <div key={label} className="grid grid-cols-3 gap-4 px-5 py-3 text-sm">
                  <dt className="font-medium text-ink-500">{label}</dt>
                  <dd className="col-span-2 text-ink-900">{value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </Container>
  )
}
