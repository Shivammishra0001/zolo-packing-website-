import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useQuery } from '@/hooks/useQuery';
import { ButtonLink, IconButton } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { UnitPrice } from '@/components/ui/Price';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';
import { ProductImage } from '@/components/sections/ProductCard';

type Item = { id: string; slug: string; name: string; material: string | null; image: string | null; priceFromMinor: number | null };

export default function WishlistPage() {
  const list = useQuery<{ items: Item[] }>('/wishlist');
  const [error, setError] = useState<string | null>(null);

  if (list.status === 'loading' && !list.data) return <Spinner label="Loading wishlist" />;
  if (list.status === 'error') return <Page title="Wishlist"><ErrorState message={list.error} onRetry={list.reload} /></Page>;
  const items = list.data?.items ?? [];

  const remove = async (id: string) => {
    setError(null);
    try {
      await api.delete(`/wishlist/${id}`);
      list.setData({ items: items.filter((i) => i.id !== id) });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Page title="Wishlist">
      <InlineError message={error} />
      {items.length === 0 ? (
        <EmptyState title="Nothing saved yet" text="Tap the heart on a product to keep it here." action={<ButtonLink to="/shop">Browse products</ButtonLink>} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {items.map((p) => (
            <li key={p.id} className="relative rounded-card bg-surface p-2">
              <Link to={`/products/${p.slug}`}>
                <ProductImage src={p.image} alt={p.name} className="aspect-square w-full rounded-2xl p-3" />
                <h2 className="mt-2 line-clamp-2 px-1 text-sm font-semibold">{p.name}</h2>
                <UnitPrice minor={p.priceFromMinor} prefix="from" className="block px-1 pt-1 pb-1 text-sm font-bold" />
              </Link>
              <IconButton aria-label={`Remove ${p.name}`} onClick={() => remove(p.id)} className="absolute top-3 right-3 size-9">
                <Trash2 className="size-4" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
