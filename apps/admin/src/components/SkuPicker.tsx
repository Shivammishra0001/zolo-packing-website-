import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatNumber, formatPaise } from '@/lib/format';
import type { SkuOption } from '@/lib/types';
import { inputClass } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/Status';

/** Type to find an active size by code, label or product name. */
export function SkuPicker({ onPick, label = 'Add a size' }: { onPick: (sku: SkuOption) => void; label?: string }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SkuOption[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .get<{ items: SkuOption[] }>(`/admin/skus?q=${encodeURIComponent(term)}`, controller.signal)
        .then((r) => {
          setResults(r.items);
          setError(null);
        })
        .catch((e: unknown) => !controller.signal.aborted && setError(errorMessage(e)));
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const shown = q.trim().length >= 2 ? results : [];

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">{label}</span>
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${label}: type a code or product name`} className={`${inputClass} pl-10`} />
      </label>
      <InlineError message={error} />
      {shown.length > 0 && (
        <ul className="mt-2 max-h-64 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
          {shown.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(s);
                  setQ('');
                  setResults([]);
                }}
                className="flex w-full justify-between gap-3 px-4 py-2 text-left text-sm hover:bg-surface-2"
              >
                <span>
                  <span className="font-medium">{s.product.name}</span> · {s.label} <span className="text-muted">({s.code})</span>
                </span>
                <span className="shrink-0 text-muted tabular-nums">
                  {formatPaise(s.basePriceMinor)} · {formatNumber(s.available)} free
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
