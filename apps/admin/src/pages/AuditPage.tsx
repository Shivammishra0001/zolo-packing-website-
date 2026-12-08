import { formatDateTime, ROLE_LABEL } from '@/lib/format';
import type { AuditEntry, StaffRole } from '@/lib/types';
import { usePaged } from '@/hooks/usePaged';
import { PageHeader, Table } from '@/components/ui/Kit';
import { LoadMore } from '@/components/ui/LoadMore';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/Status';

const ACTION_LABEL: Record<string, string> = {
  'order.status': 'Order status',
  'product.create': 'Product created',
  'product.update': 'Product changed',
  'sku.create': 'Size added',
  'sku.update': 'Size changed',
  'stock.adjust': 'Stock adjusted',
  'rfq.quote': 'Quote sent',
  'rfq.decline': 'Quote request declined',
  'staff.create': 'Staff added',
  'staff.update': 'Staff changed',
};

/** Every staff change, newest first. Append-only: nothing here can be edited or deleted. */
export default function AuditPage() {
  const log = usePaged<AuditEntry>('/admin/audit?limit=50');
  if (log.status === 'loading' && !log.data) return <Spinner label="Loading audit log" />;
  if (log.status === 'error') return <ErrorState message={log.error} onRetry={log.reload} />;
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every staff change to orders, catalogue, stock, quotes and staff." />
      <Table head={['When', 'Who', 'What', 'Record', 'Details']} empty={log.items.length === 0 && <EmptyState title="No changes yet" />}>
        {log.items.map((a) => (
          <tr key={a.id} className="align-top">
            <td className="px-4 py-3 whitespace-nowrap text-muted">{formatDateTime(a.at)}</td>
            <td className="px-4 py-3">
              {a.actor.name}
              <span className="block text-xs text-muted">{ROLE_LABEL[a.actor.role as StaffRole] ?? a.actor.role}</span>
            </td>
            <td className="px-4 py-3 font-medium">{ACTION_LABEL[a.action] ?? a.action}</td>
            <td className="px-4 py-3 font-mono text-xs">{a.entity} {a.entityId.slice(0, 8)}</td>
            <td className="max-w-md px-4 py-3">
              <code className="block truncate text-xs text-muted" title={JSON.stringify(a.data)}>{JSON.stringify(a.data)}</code>
            </td>
          </tr>
        ))}
      </Table>
      <LoadMore hasMore={log.hasMore} loading={log.loadingMore} error={log.moreError} onClick={log.loadMore} />
    </>
  );
}
