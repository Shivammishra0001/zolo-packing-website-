import { Link, useSearchParams } from 'react-router-dom';
import { formatDate, RFQ_STATUS_LABEL } from '@/lib/format';
import type { RfqRow, RfqStatus } from '@/lib/types';
import { usePaged } from '@/hooks/usePaged';
import { PageHeader, RfqBadge, Table } from '@/components/ui/Kit';
import { LoadMore } from '@/components/ui/LoadMore';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';

const FILTERS: (RfqStatus | '')[] = ['SUBMITTED', 'QUOTED', 'ACCEPTED', 'DECLINED', 'CANCELLED', ''];

export default function QuotesPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'SUBMITTED';
  const rfqs = usePaged<RfqRow>(`/admin/rfqs?limit=30${status ? `&status=${status}` : ''}`);

  return (
    <>
      <PageHeader title="Quote requests" subtitle="Bulk and custom requests from buyers. Quote against catalogue sizes; accepted quotes become orders." />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by status">
        {FILTERS.map((s) => (
          <button
            key={s || 'all'}
            type="button"
            aria-pressed={status === s}
            onClick={() => setParams({ status: s }, { replace: true })}
            className={`h-9 shrink-0 rounded-full px-3 text-sm font-medium ${status === s ? 'bg-ink text-page' : 'bg-surface hover:bg-surface-2'}`}
          >
            {s ? RFQ_STATUS_LABEL[s] : 'All'}
          </button>
        ))}
      </div>
      {rfqs.status === 'loading' && !rfqs.data ? (
        <Spinner label="Loading quote requests" />
      ) : rfqs.status === 'error' ? (
        <ErrorState message={rfqs.error} onRetry={rfqs.reload} />
      ) : (
        <>
          <Table head={['Request', 'Buyer', 'Status', 'Items', 'Versions', 'PIN', 'Received']} empty={rfqs.items.length === 0 && <EmptyState title="Nothing here" />}>
            {rfqs.items.map((r) => (
              <tr key={r.id} className="hover:bg-surface-2">
                <td className="px-4 py-3">
                  <Link to={`/quotes/${r.id}`} className="font-semibold hover:underline">{r.title}</Link>
                  <span className="block text-xs text-muted">{r.number}</span>
                </td>
                <td className="px-4 py-3">
                  {r.user.name}
                  {r.organisation && <span className="block text-xs text-muted">{r.organisation.name}</span>}
                </td>
                <td className="px-4 py-3"><RfqBadge status={r.status} /></td>
                <td className="px-4 py-3 tabular-nums">{r.lineCount}</td>
                <td className="px-4 py-3 tabular-nums">{r.quoteCount}</td>
                <td className="px-4 py-3 tabular-nums">{r.pincode}</td>
                <td className="px-4 py-3 text-muted">{formatDate(r.createdAt)}</td>
              </tr>
            ))}
          </Table>
          <LoadMore hasMore={rfqs.hasMore} loading={rfqs.loadingMore} error={rfqs.moreError} onClick={rfqs.loadMore} />
        </>
      )}
    </>
  );
}
