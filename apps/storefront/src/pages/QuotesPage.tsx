import { Link } from 'react-router-dom';
import { ChevronRight, Plus } from 'lucide-react';
import { formatDate } from '@/lib/format';
import type { Page as PageOf, RfqSummary } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { ButtonLink } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';
import { RfqStatusBadge } from '@/components/sections/RfqStatusBadge';

/** The buyer's bulk quote requests. */
export default function QuotesPage() {
  const list = useQuery<PageOf<RfqSummary>>('/rfqs?limit=50');
  const action = (
    <ButtonLink to="/quotes/new" size="sm">
      <Plus className="size-4" aria-hidden /> New request
    </ButtonLink>
  );

  if (list.status === 'loading') return <Spinner label="Loading quote requests" />;
  if (list.status === 'error') return <Page title="Bulk quotes"><ErrorState message={list.error} onRetry={list.reload} /></Page>;
  const items = list.data?.items ?? [];

  return (
    <Page title="Bulk quotes" back actions={items.length > 0 && action}>
      {items.length === 0 ? (
        <EmptyState
          title="No quote requests yet"
          text="Need large quantities, custom sizes or a better price? Tell us what you need and we'll send a quote."
          action={<ButtonLink to="/quotes/new">Request a quote</ButtonLink>}
        />
      ) : (
        <ul className="mx-auto max-w-2xl space-y-3">
          {items.map((r) => (
            <li key={r.id}>
              <Link to={`/quotes/${r.id}`} className="flex items-center gap-3 rounded-card bg-surface p-4 hover:shadow-md">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold">{r.title}</span>
                    <RfqStatusBadge status={r.status} />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {r.number} · {r.lineCount} {r.lineCount === 1 ? 'item' : 'items'} · {formatDate(r.createdAt)}
                  </p>
                </div>
                <ChevronRight className="size-5 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
