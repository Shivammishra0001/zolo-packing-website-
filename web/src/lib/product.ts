import type { Product } from './types'
import { formatPaise } from './utils'

export function productImage(product: Product): string | null {
  const [first] = product.images
  if (first) return first
  // Older rows keep a URL (not an emoji) in imageEmoji.
  return /^(https?:)?\//.test(product.imageEmoji) ? product.imageEmoji : null
}

/** Price label: sale price if set, "Price on quote" when the base price is 0. */
export function priceLabel(product: Product): string {
  const price = product.salePriceMinor ?? product.basePriceMinor
  return price > 0 ? `${formatPaise(price)} / unit` : 'Price on quote'
}
