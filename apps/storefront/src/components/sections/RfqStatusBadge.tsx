import type { RfqStatus } from '@/lib/types';
import { cn, RFQ_STATUS_LABEL } from '@/lib/format';

const tone: Record<RfqStatus, string> = {
  SUBMITTED: 'bg-surface-2 text-ink',
  QUOTED: 'bg-accent text-on-accent',
  ACCEPTED: 'bg-ink text-page',
  DECLINED: 'bg-error-surface text-error',
  CANCELLED: 'bg-surface-2 text-muted',
};

export function RfqStatusBadge({ status }: { status: RfqStatus }) {
  return <span className={cn('rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap', tone[status])}>{RFQ_STATUS_LABEL[status]}</span>;
}
