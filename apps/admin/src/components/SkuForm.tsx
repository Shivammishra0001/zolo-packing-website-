import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { paiseToRupees, parseRupees } from '@/lib/format';
import type { AdminSku } from '@/lib/types';
import { Button, IconButton } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/Status';

const GST_SLABS = [0, 500, 1200, 1800, 2800];
const num = (v: string) => (v.trim() === '' ? null : Number(v));

/** Create or edit one size: specs, MOQ, pack size, price, GST slab and bulk tiers. Prices are typed in rupees, sent in paise. */
export function SkuForm({ sku, onSubmit }: { sku?: AdminSku; onSubmit: (body: Record<string, unknown>) => Promise<void> }) {
  const [f, setF] = useState({
    code: sku?.code ?? '',
    label: sku?.label ?? '',
    lengthMm: sku?.lengthMm?.toString() ?? '',
    widthMm: sku?.widthMm?.toString() ?? '',
    heightMm: sku?.heightMm?.toString() ?? '',
    ply: sku?.ply?.toString() ?? '',
    gsm: sku?.gsm?.toString() ?? '',
    color: sku?.color ?? '',
    moq: String(sku?.moq ?? 1),
    packSize: String(sku?.packSize ?? 1),
    price: sku ? paiseToRupees(sku.basePriceMinor) : '',
    gstRateBps: String(sku?.gstRateBps ?? 1800),
    isActive: sku?.isActive ?? true,
  });
  const [tiers, setTiers] = useState((sku?.tiers ?? []).map((t) => ({ minQty: String(t.minQty), price: paiseToRupees(t.unitPriceMinor) })));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const basePriceMinor = parseRupees(f.price);
    if (!basePriceMinor) return setError('Enter the unit price in rupees, like 12.50.');
    const parsedTiers = tiers.map((t) => ({ minQty: Number(t.minQty), unitPriceMinor: parseRupees(t.price) }));
    if (parsedTiers.some((t) => !Number.isInteger(t.minQty) || t.minQty < 2 || !t.unitPriceMinor)) {
      return setError('Each bulk tier needs a minimum quantity (2 or more) and a price.');
    }
    const body: Record<string, unknown> = {
      label: f.label.trim(),
      lengthMm: num(f.lengthMm),
      widthMm: num(f.widthMm),
      heightMm: num(f.heightMm),
      ply: num(f.ply),
      gsm: num(f.gsm),
      color: f.color.trim() || null,
      moq: Number(f.moq),
      packSize: Number(f.packSize),
      basePriceMinor,
      gstRateBps: Number(f.gstRateBps),
      isActive: f.isActive,
      tiers: parsedTiers,
    };
    if (!sku) body.code = f.code.trim();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(body);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id="sku-form" onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="SKU code" value={f.code} onChange={set('code')} disabled={Boolean(sku)} hint={sku ? "Codes can't change" : 'e.g. MB-1210'} />
        <TextField label="Label" value={f.label} onChange={set('label')} hint="Shown to buyers" />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <TextField label="Length (mm)" inputMode="numeric" value={f.lengthMm} onChange={set('lengthMm')} />
        <TextField label="Width (mm)" inputMode="numeric" value={f.widthMm} onChange={set('widthMm')} />
        <TextField label="Height (mm)" inputMode="numeric" value={f.heightMm} onChange={set('heightMm')} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <TextField label="Ply" inputMode="numeric" value={f.ply} onChange={set('ply')} />
        <TextField label="GSM" inputMode="numeric" value={f.gsm} onChange={set('gsm')} />
        <TextField label="Colour" value={f.color} onChange={set('color')} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <TextField label="MOQ" inputMode="numeric" value={f.moq} onChange={set('moq')} />
        <TextField label="Pack size" inputMode="numeric" value={f.packSize} onChange={set('packSize')} />
        <TextField label="Unit price (₹)" inputMode="decimal" value={f.price} onChange={set('price')} />
        <SelectField label="GST" value={f.gstRateBps} onChange={set('gstRateBps')}>
          {GST_SLABS.map((g) => (
            <option key={g} value={g}>{g / 100}%</option>
          ))}
        </SelectField>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Bulk price tiers</legend>
        <div className="space-y-2">
          {tiers.map((t, i) => (
            <div key={i} className="flex items-end gap-2">
              <TextField className="flex-1" label="From quantity" inputMode="numeric" value={t.minQty} onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, minQty: e.target.value } : x)))} />
              <TextField className="flex-1" label="Unit price (₹)" inputMode="decimal" value={t.price} onChange={(e) => setTiers((ts) => ts.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
              <IconButton aria-label="Remove tier" onClick={() => setTiers((ts) => ts.filter((_, j) => j !== i))}>
                <Trash2 className="size-5" />
              </IconButton>
            </div>
          ))}
        </div>
        {tiers.length < 10 && (
          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setTiers((ts) => [...ts, { minQty: '', price: '' }])}>
            <Plus className="size-4" aria-hidden /> Add tier
          </Button>
        )}
      </fieldset>

      <label className="flex items-center gap-3 text-sm font-medium">
        <input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} className="size-5 accent-[var(--zp-accent)]" />
        Available to buy
      </label>
      <InlineError message={error} />
      <Button type="submit" size="lg" block loading={busy}>
        {sku ? 'Save size' : 'Add size'}
      </Button>
    </form>
  );
}
