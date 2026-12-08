import { Link } from 'react-router-dom'
import { priceLabel, productImage } from '@/lib/product'
import type { Product } from '@/lib/types'

export function ProductCard({ product }: { product: Product }) {
  const image = productImage(product)
  return (
    <Link
      to={`/products/${product.slug}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white transition-shadow hover:shadow-lg"
    >
      <div className="flex aspect-square items-center justify-center bg-ink-50">
        {image ? (
          <img src={image} alt={product.name} loading="lazy" className="size-full object-contain p-4 transition-transform group-hover:scale-105" />
        ) : (
          <span className="text-6xl" aria-hidden>
            {product.imageEmoji || '📦'}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <p className="text-xs font-medium text-ink-500">{product.category}</p>
        <h3 className="font-semibold text-ink-900 group-hover:text-brand-600">{product.name}</h3>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1 pt-3">
          <p className="font-semibold text-ink-900">{priceLabel(product)}</p>
          <p className="text-xs text-ink-500">MOQ {product.moq.toLocaleString('en-IN')}</p>
        </div>
      </div>
    </Link>
  )
}
