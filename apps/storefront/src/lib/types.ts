// Shapes returned by the public API. Only the fields the storefront reads are listed.

export type Product = {
  id: string
  slug: string
  name: string
  category: string
  subcategory: string
  description: string | null
  material: string | null
  color: string | null
  sizeLabel: string | null
  gsm: number | null
  thickness: string | null
  printing: string | null
  finishing: string | null
  customizable: boolean
  /** Integer paise. 0 means the price is given on quotation. */
  basePriceMinor: number
  salePriceMinor: number | null
  moq: number
  /** Ordered image URLs; [0] is the primary image. */
  images: string[]
  imageEmoji: string
  isFeatured: boolean
  isNewArrival: boolean
}

export type ProductList = {
  products: Product[]
  total: number
  page?: number
  limit?: number
  pages?: number
}

export type Category = {
  id: string
  name: string
  slug: string
  description: string | null
  image: string | null
  productCount: number
  subcategories: Array<{ id: string; name: string; slug: string; productCount: number }>
}
