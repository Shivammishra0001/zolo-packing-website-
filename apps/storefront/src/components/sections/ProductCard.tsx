import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import type { ProductListItem } from '@/lib/types';
import { formatNumber } from '@/lib/format';
import { UnitPrice } from '@/components/ui/Price';

export function ProductImage({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  if (!src) {
    return (
      <div className={`flex items-center justify-center bg-surface-2 ${className ?? ''}`}>
        <Package className="size-10 text-muted" aria-hidden />
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" className={`bg-surface-2 object-contain ${className ?? ''}`} />;
}

export function ProductCard({ product }: { product: ProductListItem }) {
  return (
    <Link to={`/products/${product.slug}`} className="group flex flex-col rounded-card bg-surface p-2 transition-shadow hover:shadow-lg">
      <div className="relative">
        <ProductImage src={product.image} alt={product.name} className="aspect-square w-full rounded-2xl p-3" />
        {!product.inStock && (
          <span className="absolute top-2 left-2 rounded-full bg-surface px-2.5 py-1 text-xs font-semibold text-muted">Out of stock</span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-1.5 pt-2.5 pb-1.5">
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug">{product.name}</h3>
        <p className="mt-0.5 text-xs text-muted">
          {product.material}
          {product.moqFrom !== null && <> · MOQ {formatNumber(product.moqFrom)}</>}
        </p>
        <UnitPrice minor={product.priceFromMinor} prefix="from" className="mt-auto pt-2 text-sm font-bold" />
      </div>
    </Link>
  );
}

export function ProductGrid({ products }: { products: ProductListItem[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}
