import { formatPaise } from '@/lib/format';

type Totals = { subtotalMinor: number; cgstMinor: number; sgstMinor: number; igstMinor: number; shippingMinor: number; totalMinor: number };

/** Price breakdown with the GST split the invoice will show. */
export function TotalsCard({ totals, deliveryDays }: { totals: Totals; deliveryDays?: number }) {
  const rows: [string, number][] = [['Items', totals.subtotalMinor]];
  if (totals.igstMinor) rows.push(['IGST', totals.igstMinor]);
  if (totals.cgstMinor) rows.push(['CGST', totals.cgstMinor]);
  if (totals.sgstMinor) rows.push(['SGST', totals.sgstMinor]);
  return (
    <dl className="space-y-2 rounded-card bg-surface p-4 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between">
          <dt className="text-muted">{label}</dt>
          <dd className="tabular-nums">{formatPaise(value)}</dd>
        </div>
      ))}
      <div className="flex justify-between">
        <dt className="text-muted">Shipping{deliveryDays ? ` (${deliveryDays} days)` : ''}</dt>
        <dd className="tabular-nums">{totals.shippingMinor ? formatPaise(totals.shippingMinor) : 'Free'}</dd>
      </div>
      <div className="flex justify-between border-t border-line pt-3 text-base font-bold">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatPaise(totals.totalMinor)}</dd>
      </div>
    </dl>
  );
}
