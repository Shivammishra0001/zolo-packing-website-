import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Pencil, Plus } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { formatNumber, formatPaise, imageSrc } from '@/lib/format';
import type { AdminProduct, AdminSku, CategoryOption, ProductStatus, Warehouse } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { SkuForm } from '@/components/SkuForm';
import { Button } from '@/components/ui/Button';
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field';
import { Card, PageHeader, Pill } from '@/components/ui/Kit';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';

function DetailsForm({ product, categories, onSaved }: { product?: AdminProduct; categories: CategoryOption[]; onSaved: (p: AdminProduct) => void }) {
  const [f, setF] = useState({
    name: product?.name ?? '',
    slug: product?.slug ?? '',
    description: product?.description ?? '',
    material: product?.material ?? '',
    categoryId: product?.categoryId ?? '',
    status: product?.status ?? ('DRAFT' as ProductStatus),
    images: (product?.images ?? []).join('\n'),
    customizable: product?.customizable ?? false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value });
    setSaved(false);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      name: f.name.trim(),
      slug: f.slug.trim() || undefined,
      description: f.description.trim(),
      material: f.material.trim() || null,
      categoryId: f.categoryId || null,
      status: f.status,
      customizable: f.customizable,
      images: f.images.split('\n').map((s) => s.trim()).filter(Boolean),
    };
    try {
      const res = product ? await api.patch<AdminProduct>(`/admin/products/${product.id}`, body) : await api.post<AdminProduct>('/admin/products', body);
      onSaved(res);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Name" value={f.name} onChange={set('name')} required />
        <TextField label="URL slug" value={f.slug} onChange={set('slug')} hint={product ? `/products/${product.slug}` : 'Leave empty to make one from the name'} />
      </div>
      <TextAreaField label="Description" rows={4} value={f.description} onChange={set('description')} />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField label="Material" value={f.material} onChange={set('material')} />
        <SelectField label="Category" value={f.categoryId} onChange={set('categoryId')}>
          <option value="">None</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </SelectField>
        <SelectField label="Status" value={f.status} onChange={set('status')}>
          <option value="DRAFT">Draft (hidden)</option>
          <option value="ACTIVE">Live in the shop</option>
          <option value="ARCHIVED">Archived</option>
        </SelectField>
      </div>
      <TextAreaField
        label="Image URLs"
        rows={3}
        value={f.images}
        onChange={set('images')}
        hint="One per line: https:// links or /images/ paths. The first is the main image. File upload arrives with object storage."
      />
      <label className="flex items-center gap-3 text-sm font-medium">
        <input type="checkbox" checked={f.customizable} onChange={(e) => setF({ ...f, customizable: e.target.checked })} className="size-5 accent-[var(--zp-accent)]" />
        Can be printed or customised
      </label>
      <InlineError message={error} />
      <div className="flex items-center gap-3">
        <Button type="submit" loading={busy}>{product ? 'Save details' : 'Create product'}</Button>
        {saved && <span className="text-sm text-success">Saved</span>}
      </div>
    </form>
  );
}

function StockForm({ sku, warehouses, onDone }: { sku: AdminSku; warehouses: Warehouse[]; onDone: (p: AdminProduct) => void }) {
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? '');
  const [mode, setMode] = useState<'add' | 'remove'>('add');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const level = sku.stock.find((s) => s.warehouse.id === warehouseId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(qty);
    if (!Number.isInteger(n) || n < 1) return setError('Enter a whole number of units.');
    if (reason.trim().length < 3) return setError('Say why, for the audit log (e.g. "Delivery from supplier").');
    setBusy(true);
    setError(null);
    try {
      onDone(await api.post<AdminProduct>(`/admin/skus/${sku.id}/stock`, { warehouseId, delta: mode === 'add' ? n : -n, reason: reason.trim() }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id="stock-form" onSubmit={submit} className="space-y-4" noValidate>
      <SelectField label="Warehouse" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
        {warehouses.map((w) => (
          <option key={w.id} value={w.id}>{w.code} · {w.name}</option>
        ))}
      </SelectField>
      <p className="text-sm text-muted">
        Now: {formatNumber(level?.onHand ?? 0)} on hand, {formatNumber(level?.reserved ?? 0)} held for unpaid orders, {formatNumber(level?.available ?? 0)} free.
      </p>
      <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1" role="radiogroup" aria-label="Add or remove">
        {(['add', 'remove'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`h-10 rounded-full text-sm font-medium ${mode === m ? 'bg-accent text-on-accent' : ''}`}>
            {m === 'add' ? 'Add units' : 'Remove units'}
          </button>
        ))}
      </div>
      <TextField label="Units" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} />
      <TextField label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      <InlineError message={error} />
      <Button type="submit" size="lg" block loading={busy}>Update stock</Button>
    </form>
  );
}

export default function ProductEditPage() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const product = useQuery<AdminProduct>(isNew ? null : `/admin/products/${id}`);
  const categories = useQuery<{ items: CategoryOption[] }>('/admin/categories');
  const warehouses = useQuery<{ items: Warehouse[] }>('/admin/warehouses');
  const [editing, setEditing] = useState<AdminSku | 'new' | null>(null);
  const [stocking, setStocking] = useState<AdminSku | null>(null);

  if ((!isNew && product.status === 'loading' && !product.data) || categories.status === 'loading') return <Spinner label="Loading product" />;
  if (product.status === 'error') return product.error.includes('not found') ? <EmptyState title="Product not found" /> : <ErrorState message={product.error} onRetry={product.reload} />;
  if (categories.status === 'error') return <ErrorState message={categories.error} onRetry={categories.reload} />;
  const p = product.data ?? undefined;
  const cats = categories.data?.items ?? [];

  const saveSku = async (body: Record<string, unknown>) => {
    if (!p) return;
    const res = editing === 'new' ? await api.post<AdminProduct>(`/admin/products/${p.id}/skus`, body) : await api.patch<AdminProduct>(`/admin/skus/${(editing as AdminSku).id}`, body);
    product.setData(res);
    setEditing(null);
  };

  return (
    <>
      <PageHeader
        title={p ? p.name : 'New product'}
        subtitle={p ? `From ${p.priceFromMinor !== null ? formatPaise(p.priceFromMinor) : '—'} · ${p.skus.length} sizes` : 'Create it as a draft, add sizes and stock, then put it live.'}
        actions={p && <Pill tone={p.status === 'ACTIVE' ? 'accent' : 'neutral'}>{p.status === 'ACTIVE' ? 'Live' : p.status === 'DRAFT' ? 'Draft' : 'Archived'}</Pill>}
      />
      <div className="space-y-4">
        <Card title="Details">
          <DetailsForm
            key={p?.id ?? 'new'}
            product={p}
            categories={cats}
            onSaved={(saved) => (isNew ? navigate(`/products/${saved.id}`, { replace: true }) : product.setData(saved))}
          />
        </Card>

        {p && (
          <Card title="Sizes, prices and stock" actions={<Button size="sm" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Add size</Button>}>
            {p.skus.length === 0 ? (
              <p className="text-sm text-muted">No sizes yet. Add one to set a price and stock; a product needs an active size to go live.</p>
            ) : (
              <ul className="space-y-3">
                {p.skus.map((s) => (
                  <li key={s.id} className="rounded-2xl border border-line p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {p.images[0] && <img src={imageSrc(p.images[0]) ?? undefined} alt="" className="size-12 rounded-xl bg-white object-contain" />}
                        <div className="text-sm">
                          <p className="font-semibold">
                            {s.label} <span className="font-normal text-muted">({s.code})</span> {!s.isActive && <Pill>Off</Pill>}
                          </p>
                          <p className="text-muted">
                            {formatPaise(s.basePriceMinor)} · GST {s.gstRateBps / 100}% · MOQ {formatNumber(s.moq)}
                            {s.packSize > 1 && ` · packs of ${formatNumber(s.packSize)}`}
                          </p>
                          {s.tiers.length > 0 && (
                            <p className="text-muted">Tiers: {s.tiers.map((t) => `${formatNumber(t.minQty)}+ at ${formatPaise(t.unitPriceMinor)}`).join(', ')}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button variant="secondary" size="sm" onClick={() => setStocking(s)} disabled={!warehouses.data?.items.length}>Stock</Button>
                        <Button variant="ghost" size="sm" onClick={() => setEditing(s)}><Pencil className="size-4" aria-hidden /> Edit</Button>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      {s.stock.length === 0 ? (
                        <span className="text-muted">No stock recorded</span>
                      ) : (
                        s.stock.map((l) => (
                          <span key={l.id} className="rounded-full bg-surface-2 px-3 py-1 tabular-nums">
                            {l.warehouse.code}: {formatNumber(l.onHand)} on hand · {formatNumber(l.reserved)} held · <b>{formatNumber(l.available)} free</b>
                          </span>
                        ))
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add size' : 'Edit size'}>
        {editing !== null && <SkuForm key={editing === 'new' ? 'new' : editing.id} sku={editing === 'new' ? undefined : editing} onSubmit={saveSku} />}
      </Sheet>
      <Sheet open={stocking !== null} onClose={() => setStocking(null)} title={stocking ? `Stock for ${stocking.code}` : ''}>
        {stocking && (
          <StockForm
            key={stocking.id}
            sku={stocking}
            warehouses={warehouses.data?.items ?? []}
            onDone={(res) => {
              product.setData(res);
              setStocking(null);
            }}
          />
        )}
      </Sheet>
    </>
  );
}
