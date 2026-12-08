import { formatPaise } from '@/lib/format';

/** "₹12.50 /unit", or "Price on request" when the catalogue has no price. */
export function UnitPrice({ minor, prefix, className }: { minor: number | null; prefix?: string; className?: string }) {
  if (minor === null) return <span className={className}>Price on request</span>;
  return (
    <span className={className}>
      {prefix && <span className="font-normal text-muted">{prefix} </span>}
      {formatPaise(minor)}
      <span className="text-xs font-normal text-muted"> /unit</span>
    </span>
  );
}
