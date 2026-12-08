import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Boxes, Building2, Palette, Recycle, Search } from 'lucide-react';
import heroImage from '@/assets/images/mailer-box.webp';
import { useAuth } from '@/context/auth';
import { useQuery } from '@/hooks/useQuery';
import type { Category, ProductPage } from '@/lib/types';
import { ButtonLink } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Page } from '@/components/ui/Page';
import { ErrorState, SkeletonCard } from '@/components/ui/Status';
import { ProductGrid } from '@/components/sections/ProductCard';

/** Shortcuts named in the design. Live ones link; the rest are labelled until their phase ships. */
const shortcuts: { label: string; icon: typeof Boxes; to?: string; phase?: 'P1' | 'P2' }[] = [
  { label: 'Bulk quote', icon: Building2, to: '/quotes/new' },
  { label: 'Startup kits', icon: Boxes, phase: 'P1' },
  { label: 'Custom', icon: Palette, phase: 'P1' },
  { label: 'Recycle', icon: Recycle, phase: 'P2' },
];

export default function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const categories = useQuery<{ items: Category[] }>('/categories');
  const products = useQuery<ProductPage>('/products?limit=10');

  const search = (e: FormEvent) => {
    e.preventDefault();
    navigate(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : '/shop');
  };

  return (
    <Page>
      <p className="text-sm text-muted">{user ? `Hello, ${user.name.split(' ')[0]}` : 'Welcome to Zolo'}</p>
      <h1 className="mt-1 text-2xl font-bold leading-tight">Packaging for every business</h1>

      <form onSubmit={search} role="search" className="relative mt-4">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <label htmlFor="home-search" className="sr-only">
          Search packaging
        </label>
        <input
          id="home-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search boxes, mailers, tape…"
          className="h-13 w-full rounded-full bg-surface pr-4 pl-12 text-base outline-none placeholder:text-muted focus:ring-2 focus:ring-ink"
        />
      </form>

      {categories.data && categories.data.items.length > 0 && (
        <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" aria-label="Categories">
          <Chip active onClick={() => navigate('/shop')}>
            All
          </Chip>
          {categories.data.items.map((c) => (
            <Chip key={c.slug} onClick={() => navigate(`/shop?category=${c.slug}`)}>
              {c.name}
            </Chip>
          ))}
        </div>
      )}

      <section className="mt-5 grid overflow-hidden rounded-card bg-accent text-on-accent sm:grid-cols-2">
        <div className="p-6 sm:p-8">
          <p className="text-sm font-semibold">Pack Smart. Grow Faster.</p>
          <h2 className="mt-2 text-2xl font-bold leading-tight">Branded mailers from 100 units</h2>
          <p className="mt-2 text-sm opacity-80">Bulk tier pricing, GST invoice, delivered to your door.</p>
          <ButtonLink to="/shop?category=boxes" variant="dark" className="mt-5">
            Shop boxes <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        </div>
        <img src={heroImage} alt="Kraft mailer box" className="h-44 w-full object-contain p-4 sm:h-full" />
      </section>

      <section className="mt-6" aria-labelledby="shortcuts-title">
        <h2 id="shortcuts-title" className="sr-only">
          Services
        </h2>
        <ul className="grid grid-cols-4 gap-2">
          {shortcuts.map(({ label, icon: Icon, phase, to }) =>
            to ? (
              <li key={label}>
                <Link to={to} className="flex flex-col items-center gap-1.5 text-center">
                  <span className="flex size-14 items-center justify-center rounded-full bg-accent text-on-accent">
                    <Icon className="size-6" aria-hidden />
                  </span>
                  <span className="text-xs font-medium">{label}</span>
                  <span className="text-[10px] font-medium text-muted">For businesses</span>
                </Link>
              </li>
            ) : (
              <li key={label} className="flex flex-col items-center gap-1.5 text-center" aria-label={`${label}, coming soon`}>
                <span className="flex size-14 items-center justify-center rounded-full bg-surface">
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="text-xs font-medium">{label}</span>
                <span className="text-[10px] font-medium text-muted">Coming {phase === 'P1' ? 'soon' : 'later'}</span>
              </li>
            ),
          )}
        </ul>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-lg font-bold">New in the catalogue</h2>
          <Link to="/shop" className="text-sm font-semibold underline-offset-4 hover:underline">
            See all
          </Link>
        </div>
        {products.status === 'error' && <ErrorState message={products.error} onRetry={products.reload} />}
        {products.status === 'loading' && !products.data && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        )}
        {products.data && <ProductGrid products={products.data.items} />}
      </section>
    </Page>
  );
}
