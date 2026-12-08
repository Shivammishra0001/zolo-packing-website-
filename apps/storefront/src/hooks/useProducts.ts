import type { Category, Product, ProductList } from '@/lib/types'
import { useApi } from './useApi'

type ProductQuery = { search?: string; categoryId?: string; limit?: number; page?: number }

export function useProducts({ search, categoryId, limit = 24, page = 1 }: ProductQuery = {}) {
  const params = new URLSearchParams({ limit: String(limit), page: String(page) })
  if (search) params.set('q', search)
  if (categoryId) params.set('categoryId', categoryId)
  return useApi<ProductList>(`/products?${params}`)
}

/** The public API has no single-product route yet, so look the slug up in the catalog. */
export function useProduct(slug: string | undefined) {
  const result = useApi<ProductList>(slug ? '/products?limit=500' : null)
  const product: Product | undefined = result.data?.products.find((p) => p.slug === slug)
  return { ...result, product }
}

export function useCategories() {
  return useApi<{ tree: Category[] }>('/categories?level=parent')
}
