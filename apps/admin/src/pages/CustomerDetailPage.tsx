import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/context/auth';
import { formatDate, formatPaise } from '@/lib/format';
import type { CustomerDetail } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Card, OrderBadge, PageHeader, Pill, RfqBadge } from '@/components/ui/Kit';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const customer = useQuery<CustomerDetail>(`/admin/customers/${id}`);
  if (customer.status === 'loading' && !customer.data) return <Spinner label="Loading customer" />;
  if (customer.status === 'error') return customer.error.includes('not found') ? <EmptyState title="Customer not found" /> : <ErrorState message={customer.error} onRetry={customer.reload} />;
  const c = customer.data;
  if (!c) return null;
  const org = c.membership?.organisation;

  return (
    <>
      <PageHeader title={c.name} subtitle={`${c.email ?? c.phone ?? ''} · joined ${formatDate(c.createdAt)}`} actions={<Pill tone={c.accountType === 'BUSINESS' ? 'accent' : 'neutral'}>{c.accountType === 'BUSINESS' ? 'Business' : 'Personal'}</Pill>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card title="Recent orders">
            {c.orders.length === 0 ? (
              <p className="text-sm text-muted">No orders yet.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {c.orders.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                    {can('orders.view') ? <Link to={`/orders/${o.id}`} className="font-medium underline">{o.number}</Link> : <span className="font-medium">{o.number}</span>}
                    <OrderBadge status={o.status} />
                    <span className="ml-auto tabular-nums">{formatPaise(o.totalMinor)}</span>
                    <span className="w-24 text-right text-muted">{formatDate(o.placedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Quote requests">
            {c.rfqs.length === 0 ? (
              <p className="text-sm text-muted">None.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {c.rfqs.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    {can('rfqs.view') ? <Link to={`/quotes/${r.id}`} className="font-medium underline">{r.title}</Link> : <span>{r.title}</span>}
                    <RfqBadge status={r.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <aside className="space-y-4">
          {org && (
            <Card title="Company">
              <p className="text-sm font-medium">{org.name}</p>
              <p className="font-mono text-xs text-muted">{org.gstin ? `GSTIN ${org.gstin}` : 'No GSTIN'}</p>
              {org.stateCode && <p className="text-xs text-muted">Registered in {org.stateCode}</p>}
            </Card>
          )}
          <Card title="Addresses">
            {c.addresses.length === 0 ? (
              <p className="text-sm text-muted">None saved.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {c.addresses.map((a) => (
                  <li key={a.id}>
                    <p className="font-medium">{a.name}</p>
                    <p className="text-muted">{a.line1}, {a.city}, {a.stateCode} {a.pincode}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </>
  );
}
