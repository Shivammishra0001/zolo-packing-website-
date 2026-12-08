import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { formatDate } from '@/lib/format';
import type { CustomerRow } from '@/lib/types';
import { usePaged } from '@/hooks/usePaged';
import { inputClass } from '@/components/ui/Field';
import { PageHeader, Pill, Table } from '@/components/ui/Kit';
import { LoadMore } from '@/components/ui/LoadMore';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';

export default function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const type = params.get('type') ?? '';
  const q = params.get('q') ?? '';
  const [draft, setDraft] = useState(q);
  const query = new URLSearchParams({ limit: '30' });
  if (type) query.set('type', type);
  if (q) query.set('q', q);
  const customers = usePaged<CustomerRow>(`/admin/customers?${query}`);
  const set = (patch: Record<string, string>) => {
    const p = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    setParams(p, { replace: true });
  };
  const search = (e: FormEvent) => {
    e.preventDefault();
    set({ q: draft.trim() });
  };

  return (
    <>
      <PageHeader title="Customers" subtitle="Shop accounts. Staff accounts are under Staff & roles." />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form onSubmit={search} role="search" className="relative lg:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input aria-label="Search customers" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Name, email, mobile, company or GSTIN" className={`${inputClass} pl-10`} />
        </form>
        <div className="flex gap-2" role="group" aria-label="Filter by account type">
          {([['', 'All'], ['BUSINESS', 'Business'], ['PERSONAL', 'Personal']] as const).map(([v, label]) => (
            <button key={label} type="button" aria-pressed={type === v} onClick={() => set({ type: v })} className={`h-9 rounded-full px-3 text-sm font-medium ${type === v ? 'bg-ink text-page' : 'bg-surface hover:bg-surface-2'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {customers.status === 'loading' && !customers.data ? (
        <Spinner label="Loading customers" />
      ) : customers.status === 'error' ? (
        <ErrorState message={customers.error} onRetry={customers.reload} />
      ) : (
        <>
          <Table head={['Customer', 'Type', 'Company', 'Orders', 'Quotes', 'Joined']} empty={customers.items.length === 0 && <EmptyState title="No customers match" />}>
            {customers.items.map((c) => (
              <tr key={c.id} className="hover:bg-surface-2">
                <td className="px-4 py-3">
                  <Link to={`/customers/${c.id}`} className="font-semibold hover:underline">{c.name}</Link>
                  <span className="block text-xs text-muted">{c.email ?? c.phone}</span>
                </td>
                <td className="px-4 py-3"><Pill tone={c.accountType === 'BUSINESS' ? 'accent' : 'neutral'}>{c.accountType === 'BUSINESS' ? 'Business' : 'Personal'}</Pill></td>
                <td className="px-4 py-3">
                  {c.organisation?.name ?? '—'}
                  {c.organisation?.gstin && <span className="block font-mono text-xs text-muted">{c.organisation.gstin}</span>}
                </td>
                <td className="px-4 py-3 tabular-nums">{c.orderCount}</td>
                <td className="px-4 py-3 tabular-nums">{c.rfqCount}</td>
                <td className="px-4 py-3 text-muted">{formatDate(c.createdAt)}</td>
              </tr>
            ))}
          </Table>
          <LoadMore hasMore={customers.hasMore} loading={customers.loadingMore} error={customers.moreError} onClick={customers.loadMore} />
        </>
      )}
    </>
  );
}
