import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Power, PowerOff, Truck } from "lucide-react";
import { adminPickupApi, VEHICLE_LABEL, VEHICLES, type Collector, type Vehicle } from "@/lib/api/waste-pickup";
import { describeApiError } from "@/lib/api/client";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/utils/cn";
import { Badge, Button, Dialog } from "../../components/ui";
import { DataTable, TableSkeleton, type Column } from "../../components/DataTable";
import { EmptyState, ErrorState } from "../../components/Panel";
import { errorsFrom, Field, FIELD, FIELD_ERR, RowActions, SwitchRow, type FormErrors } from "../marketing/shared";

// Collection partners: people who pick up waste for Zolo. Each one is a User
// with the collection_partner role (they sign in to /collector) plus a profile
// the matcher uses: base location, service radius, vehicle capacity, availability.

const COORD = /^-?\d{1,3}(\.\d+)?$/;
const INT = /^\d+$/;

function CollectorDialog({ open, collector, onClose, onSaved }: { open: boolean; collector: Collector | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const isNew = !collector;
  const [form, setForm] = useState({ name: "", phone: "", email: "", password: "", vehicleType: "three_wheeler" as Vehicle, capacityKg: "", baseLat: "", baseLng: "", serviceRadiusKm: "10", isAvailable: true, isActive: true });
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!open) return;
    setForm({
      name: collector?.name ?? "", phone: collector?.phone ?? "", email: "", password: "",
      vehicleType: collector?.vehicleType ?? "three_wheeler", capacityKg: collector ? String(collector.capacityKg) : "",
      baseLat: collector ? String(collector.baseLat) : "", baseLng: collector ? String(collector.baseLng) : "",
      serviceRadiusKm: collector ? String(collector.serviceRadiusKm) : "10", isAvailable: collector?.isAvailable ?? true, isActive: collector?.isActive ?? true,
    });
    setErrors({}); setSaving(false);
  }, [open, collector]);

  const save = async () => {
    const e: FormErrors = {};
    if (isNew && form.name.trim().length < 2) e.name = "Enter the collector's name.";
    if (isNew && form.phone.replace(/\D/g, "").length < 10) e.phone = "Enter a 10-digit mobile number (also their WhatsApp).";
    if (isNew && form.password.length < 8) e.password = "At least 8 characters. Share it with them privately.";
    if (!INT.test(form.capacityKg) || Number(form.capacityKg) < 1) e.capacityKg = "Whole kilograms, at least 1.";
    if (!COORD.test(form.baseLat.trim()) || Math.abs(Number(form.baseLat)) > 90) e.baseLat = "Latitude, e.g. 28.5355";
    if (!COORD.test(form.baseLng.trim()) || Math.abs(Number(form.baseLng)) > 180) e.baseLng = "Longitude, e.g. 77.3910";
    if (!INT.test(form.serviceRadiusKm) || Number(form.serviceRadiusKm) < 1) e.serviceRadiusKm = "Whole kilometres, at least 1.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const profile = { vehicleType: form.vehicleType, capacityKg: Number(form.capacityKg), baseLat: Number(form.baseLat), baseLng: Number(form.baseLng), serviceRadiusKm: Number(form.serviceRadiusKm), isAvailable: form.isAvailable, isActive: form.isActive };
    setSaving(true);
    try {
      if (isNew) await adminPickupApi.createCollector({ ...profile, name: form.name.trim(), phone: form.phone, email: form.email.trim() || undefined, password: form.password });
      else await adminPickupApi.updateCollector(collector.id, profile);
      toast.success(isNew ? "Collector added" : "Collector updated", isNew ? "They can sign in at /collector with their mobile number." : undefined);
      onSaved();
    } catch (err) { setErrors(errorsFrom(err, "Could not save the collector.")); }
    finally { setSaving(false); }
  };

  const input = (k: keyof typeof form, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input value={String(form[k])} onChange={(ev) => set(k, ev.target.value as never)} className={cn(FIELD, errors[k] && FIELD_ERR)} {...props} />
  );

  return (
    <Dialog
      open={open} onClose={onClose} size="lg"
      title={isNew ? "Add collector" : `Edit ${collector.name}`}
      description="Matching uses the base location, service radius, vehicle capacity and availability below."
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" loading={saving} onClick={save}>Save collector</Button></>}
    >
      <form className="space-y-4" onSubmit={(ev) => { ev.preventDefault(); void save(); }} noValidate>
        {errors.form && <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">{errors.form}</p>}
        {isNew && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" required error={errors.name}>{input("name", { maxLength: 120, autoComplete: "off" })}</Field>
            <Field label="Mobile / WhatsApp" required error={errors.phone} hint="Offers are sent to this number on WhatsApp.">{input("phone", { inputMode: "tel", placeholder: "98765 43210" })}</Field>
            <Field label="Email" hint="Optional." error={errors.email}>{input("email", { type: "email", autoComplete: "off" })}</Field>
            <Field label="Temporary password" required error={errors.password}>{input("password", { type: "password", autoComplete: "new-password" })}</Field>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vehicle" required>
            <select value={form.vehicleType} onChange={(ev) => set("vehicleType", ev.target.value as Vehicle)} className={FIELD}>
              {VEHICLES.map((v) => <option key={v} value={v}>{VEHICLE_LABEL[v]}</option>)}
            </select>
          </Field>
          <Field label="Carrying capacity (kg)" required error={errors.capacityKg}>{input("capacityKg", { inputMode: "numeric", placeholder: "300" })}</Field>
          <Field label="Base latitude" required error={errors.baseLat}>{input("baseLat", { inputMode: "decimal", placeholder: "28.5355" })}</Field>
          <Field label="Base longitude" required error={errors.baseLng}>{input("baseLng", { inputMode: "decimal", placeholder: "77.3910" })}</Field>
          <Field label="Service radius (km)" required error={errors.serviceRadiusKm} hint="Estimated road distance from the base.">{input("serviceRadiusKm", { inputMode: "numeric" })}</Field>
        </div>
        <SwitchRow title="Available for pickups" hint="Collectors can also switch this themselves in their app." checked={form.isAvailable} onChange={(v) => set("isAvailable", v)} />
        <SwitchRow title="Active" hint="Inactive collectors are never offered pickups and cannot use the collector app." checked={form.isActive} onChange={(v) => set("isActive", v)} />
      </form>
    </Dialog>
  );
}

export default function CollectorsSection() {
  const toast = useToast();
  const [rows, setRows] = useState<Collector[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Collector | null>(null);
  const [dialog, setDialog] = useState(false);

  const load = useCallback(async () => {
    try { setError(null); setRows((await adminPickupApi.collectors()).collectors); }
    catch (e) { setError(describeApiError(e).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const toggle = async (c: Collector) => {
    try { await adminPickupApi.updateCollector(c.id, { isActive: !c.isActive }); toast.success(c.isActive ? "Collector deactivated" : "Collector activated"); await load(); }
    catch (e) { toast.error("Couldn't update the collector", describeApiError(e).message); }
  };

  const columns: Column<Collector>[] = [
    { key: "name", header: "Collector", render: (c) => <span className="block"><span className="font-semibold erp-text">{c.name}</span><span className="block text-xs erp-text-muted">{c.phone ?? c.whatsappNumber}</span></span> },
    { key: "vehicle", header: "Vehicle", hideBelow: "sm", render: (c) => <span className="erp-text-muted">{VEHICLE_LABEL[c.vehicleType] ?? c.vehicleType} · {c.capacityKg} kg</span> },
    { key: "area", header: "Coverage", hideBelow: "md", render: (c) => <span className="erp-text-muted">{c.serviceRadiusKm} km from {c.baseLat.toFixed(3)}, {c.baseLng.toFixed(3)}</span> },
    { key: "open", header: "Open pickups", hideBelow: "md", render: (c) => <span className="erp-text-muted">{c.openAssignments ?? 0}</span> },
    { key: "status", header: "Status", render: (c) => !c.isActive ? <Badge tone="neutral" dot>Inactive</Badge> : c.isAvailable ? <Badge tone="success" dot>Available</Badge> : <Badge tone="warning" dot>Unavailable</Badge> },
    {
      key: "actions", header: <span className="sr-only">Actions</span>, className: "w-12", render: (c) => (
        <RowActions label={`Actions for ${c.name}`} actions={[
          { label: "Edit", icon: Pencil, onClick: () => { setEditing(c); setDialog(true); } },
          { label: c.isActive ? "Deactivate" : "Activate", icon: c.isActive ? PowerOff : Power, onClick: () => void toggle(c) },
        ]} />
      ),
    },
  ];

  return (
    <div className="erp-card card-shadow">
      <div className="flex flex-col gap-3 border-b erp-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-2xl text-sm erp-text-muted">Collectors sign in at <span className="font-mono">/collector</span> to accept pickups, weigh the material and confirm collection with the customer's code.</p>
        <Button variant="primary" icon={Plus} onClick={() => { setEditing(null); setDialog(true); }}>Add collector</Button>
      </div>
      <div className="p-4">
        {rows === null && !error && <TableSkeleton rows={3} cols={5} />}
        {error && <ErrorState message={error} onRetry={() => void load()} />}
        {rows !== null && !error && rows.length === 0 && <EmptyState icon={Truck} title="No collectors yet" message="Add the people who collect waste. Pickups can only be assigned to an active collector." />}
        {rows !== null && !error && rows.length > 0 && <DataTable caption="Collectors" columns={columns} rows={rows} rowKey={(c) => c.id} />}
      </div>
      <CollectorDialog open={dialog} collector={editing} onClose={() => setDialog(false)} onSaved={() => { setDialog(false); void load(); }} />
    </div>
  );
}
