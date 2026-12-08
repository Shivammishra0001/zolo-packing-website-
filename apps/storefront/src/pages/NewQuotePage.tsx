import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { api, errorMessage } from '@/lib/api';
import type { ProductDetail, Rfq } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button, IconButton } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Page } from '@/components/ui/Page';
import { InlineError } from '@/components/ui/Status';

type Line = { key: number; description: string; quantity: string; skuId?: string };
let nextKey = 1;
/** Today's date (yyyy-mm-dd), the earliest "needed by" date. */
const today = () => new Date().toISOString().slice(0, 10);
const blankLine = (): Line => ({ key: nextKey++, description: '', quantity: '' });

/** Request a bulk quote. Opened from a product, the first line starts with that product and size. */
export default function NewQuotePage() {
  const { organisation } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const productSlug = params.get('product');
  const skuId = params.get('sku');
  const product = useQuery<ProductDetail>(productSlug ? `/products/${encodeURIComponent(productSlug)}` : null);

  const [title, setTitle] = useState('');
  const [pincode, setPincode] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [prefilled, setPrefilled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [minDate] = useState(today);

  // Fill the first line once the product loads (render-time update, no effect needed).
  if (!prefilled && product.data) {
    const sku = product.data.skus.find((s) => s.id === skuId) ?? product.data.skus[0];
    setPrefilled(true);
    setTitle(product.data.name);
    setLines([{ key: nextKey++, description: sku ? `${product.data.name}, ${sku.label}` : product.data.name, quantity: '', skuId: sku?.id }]);
  }

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) return setError('Give your request a short title, like "Boxes for Diwali orders".');
    if (!/^[1-9]\d{5}$/.test(pincode)) return setError('Enter the 6-digit delivery PIN code.');
    const parsed = lines.map((l) => ({ ...l, qty: Number(l.quantity) }));
    if (parsed.some((l) => l.description.trim().length < 3)) return setError('Describe each item in a few words.');
    if (parsed.some((l) => !Number.isInteger(l.qty) || l.qty < 1)) return setError('Enter a whole-number quantity for each item.');
    setBusy(true);
    setError(null);
    try {
      const rfq = await api.post<Rfq>('/rfqs', {
        title: title.trim(),
        pincode,
        neededBy: neededBy || undefined,
        notes: notes.trim(),
        lines: parsed.map((l) => ({ description: l.description.trim(), quantity: l.qty, skuId: l.skuId })),
      });
      navigate(`/quotes/${rfq.id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Page title="Request a bulk quote" back>
      <form onSubmit={submit} noValidate className="mx-auto max-w-2xl space-y-5">
        <p className="text-sm text-muted">
          Tell us what you need. Our team replies with a quote you can accept online; accepted quotes become a normal order.
          {organisation && ` The request is linked to ${organisation.name}.`}
        </p>
        <div className="space-y-4 rounded-card bg-surface p-4">
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="Boxes for our launch" />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Delivery PIN code" inputMode="numeric" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))} />
            <TextField label="Needed by (optional)" type="date" min={minDate} value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
          </div>
        </div>

        <section aria-labelledby="items-title" className="space-y-3">
          <h2 id="items-title" className="font-semibold">Items</h2>
          {lines.map((l, i) => (
            <div key={l.key} className="flex items-end gap-2 rounded-card bg-surface p-4">
              <TextField
                className="flex-1"
                label={`Item ${i + 1}`}
                value={l.description}
                onChange={(e) => update(l.key, { description: e.target.value })}
                placeholder="e.g. 12×10×6 in, 5-ply, printed one colour"
                maxLength={500}
              />
              <TextField
                className="w-28"
                label="Quantity"
                inputMode="numeric"
                value={l.quantity}
                onChange={(e) => update(l.key, { quantity: e.target.value.replace(/\D/g, '') })}
              />
              {lines.length > 1 && (
                <IconButton aria-label={`Remove item ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                  <Trash2 className="size-5" />
                </IconButton>
              )}
            </div>
          ))}
          {lines.length < 20 && (
            <Button type="button" variant="secondary" onClick={() => setLines((ls) => [...ls, blankLine()])}>
              <Plus className="size-4" aria-hidden /> Add item
            </Button>
          )}
        </section>

        <div className="rounded-card bg-surface p-4">
          <label htmlFor="rfq-notes" className="mb-1.5 block text-sm font-medium">
            Anything else? (optional)
          </label>
          <textarea
            id="rfq-notes"
            rows={4}
            maxLength={4000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-2xl border border-line bg-surface p-4 text-base outline-none focus:border-ink"
            placeholder="Printing, materials, delivery schedule, target price…"
          />
        </div>

        <InlineError message={error} />
        <Button type="submit" size="lg" block loading={busy}>
          Send request
        </Button>
      </form>
    </Page>
  );
}
