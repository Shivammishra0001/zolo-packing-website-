import { useCallback, useEffect, useState } from "react";
import { CalendarClock, MapPinned, Pencil, Plus, Settings2 } from "lucide-react";
import { adminPickupApi, hhmm, type OpenSlot, type PickupSettings, type ServiceArea, type SlotWindow } from "@/lib/api/waste-pickup";
import { describeApiError } from "@/lib/api/client";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/utils/cn";
import { Badge, Button, Dialog } from "../../components/ui";
import { EmptyState, ErrorState, ListSkeleton, Panel } from "../../components/Panel";
import { errorsFrom, Field, FIELD, FIELD_ERR, SwitchRow, type FormErrors } from "../marketing/shared";

// Where and when WhatsApp pickups can be booked, and how collectors are
// assigned. Nothing is seeded: until an admin adds a service area and a slot
// window, the WhatsApp flow tells customers pickup is not available yet.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const COORD = /^-?\d{1,3}(\.\d+)?$/;
const toMinutes = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

function SettingsPanel() {
  const toast = useToast();
  const [s, setS] = useState<PickupSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setError(null); setS(await adminPickupApi.settings()); } catch (e) { setError(describeApiError(e).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (patch: Partial<Omit<PickupSettings, "updatedAt">>) => {
    setBusy(true);
    try { setS(await adminPickupApi.saveSettings(patch)); toast.success("Pickup settings saved"); }
    catch (e) { toast.error("Couldn't save", describeApiError(e).message); }
    finally { setBusy(false); }
  };
  const number = (key: "offerMinutes" | "quoteValidityHours" | "slotDaysAhead", label: string, hint: string, min: number, max: number) => (
    <Field label={label} hint={hint}>
      <input type="number" min={min} max={max} defaultValue={s?.[key]} disabled={busy} key={`${key}-${s?.[key]}`}
        onBlur={(e) => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= min && v <= max && v !== s?.[key]) void save({ [key]: v }); }}
        className={FIELD} />
    </Field>
  );

  return (
    <Panel title={<span className="flex items-center gap-2"><Settings2 className="h-4 w-4" aria-hidden /> Assignment &amp; booking</span>}>
      {error && <ErrorState message={error} onRetry={() => void load()} />}
      {!s && !error && <ListSkeleton rows={3} />}
      {s && (
        <div className="space-y-4">
          <SwitchRow title="Auto-assign collectors" hint="When a customer books a slot, offer the pickup to the nearest eligible collector. If they decline or do not answer in time, it moves to the next one. Off: an admin assigns every pickup." checked={s.autoAssign} disabled={busy} onChange={(v) => void save({ autoAssign: v })} />
          <div className="grid gap-4 sm:grid-cols-3">
            {number("offerMinutes", "Offer time (minutes)", "How long a collector has to accept.", 5, 1440)}
            {number("quoteValidityHours", "Quote valid for (hours)", "An unbooked WhatsApp quote expires after this.", 1, 336)}
            {number("slotDaysAhead", "Days of slots offered", "How far ahead customers can book.", 1, 14)}
          </div>
        </div>
      )}
    </Panel>
  );
}

function AreaDialog({ area, open, onClose, onSaved }: { area: ServiceArea | null; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: "", lat: "", lng: "", radius: "15", active: true });
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) { setF({ name: area?.name ?? "", lat: area ? String(area.centreLat) : "", lng: area ? String(area.centreLng) : "", radius: area ? String(area.radiusKm) : "15", active: area?.isActive ?? true }); setErrors({}); }
  }, [open, area]);
  const save = async () => {
    const e: FormErrors = {};
    if (f.name.trim().length < 2) e.name = "Name the area, e.g. Noida.";
    if (!COORD.test(f.lat.trim()) || Math.abs(Number(f.lat)) > 90) e.centreLat = "Latitude, e.g. 28.5355";
    if (!COORD.test(f.lng.trim()) || Math.abs(Number(f.lng)) > 180) e.centreLng = "Longitude, e.g. 77.3910";
    if (!/^\d+$/.test(f.radius) || Number(f.radius) < 1 || Number(f.radius) > 200) e.radiusKm = "1–200 km.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const body = { name: f.name.trim(), centreLat: Number(f.lat), centreLng: Number(f.lng), radiusKm: Number(f.radius), isActive: f.active };
    setSaving(true);
    try { area ? await adminPickupApi.updateArea(area.id, body) : await adminPickupApi.createArea(body); onSaved(); }
    catch (err) { setErrors(errorsFrom(err, "Could not save the area.")); }
    finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={area ? `Edit ${area.name}` : "Add service area"}
      description="A shared WhatsApp location inside any active circle can book a pickup. Outside, the customer is told politely and the team is notified."
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" loading={saving} onClick={save}>Save area</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        {errors.form && <p role="alert" className="text-xs font-semibold text-red-600">{errors.form}</p>}
        <Field label="Name" required error={errors.name}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} className={cn(FIELD, errors.name && FIELD_ERR)} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Centre latitude" required error={errors.centreLat}><input value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} inputMode="decimal" className={cn(FIELD, errors.centreLat && FIELD_ERR)} /></Field>
          <Field label="Centre longitude" required error={errors.centreLng}><input value={f.lng} onChange={(e) => setF({ ...f, lng: e.target.value })} inputMode="decimal" className={cn(FIELD, errors.centreLng && FIELD_ERR)} /></Field>
          <Field label="Radius (km)" required error={errors.radiusKm}><input value={f.radius} onChange={(e) => setF({ ...f, radius: e.target.value })} inputMode="numeric" className={cn(FIELD, errors.radiusKm && FIELD_ERR)} /></Field>
        </div>
        <SwitchRow title="Active" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
      </form>
    </Dialog>
  );
}

function WindowDialog({ win, open, onClose, onSaved }: { win: SlotWindow | null; open: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ label: "", start: "10:00", end: "13:00", capacity: "5", weekdays: [1, 2, 3, 4, 5, 6], active: true });
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setF(win ? { label: win.label, start: hhmm(win.startMinute), end: hhmm(win.endMinute % 1440), capacity: String(win.capacity), weekdays: win.weekdays, active: win.isActive }
        : { label: "", start: "10:00", end: "13:00", capacity: "5", weekdays: [1, 2, 3, 4, 5, 6], active: true });
      setErrors({});
    }
  }, [open, win]);
  const save = async () => {
    const e: FormErrors = {};
    const startMinute = toMinutes(f.start);
    const endMinute = toMinutes(f.end) || 1440;
    if (endMinute <= startMinute) e.endMinute = "Must end after it starts (same day).";
    if (!/^\d+$/.test(f.capacity) || Number(f.capacity) < 1) e.capacity = "At least 1 pickup.";
    if (!f.weekdays.length) e.weekdays = "Pick at least one day.";
    setErrors(e);
    if (Object.keys(e).length) return;
    const label = f.label.trim() || `${f.start} – ${f.end}`;
    const body = { label, startMinute, endMinute, capacity: Number(f.capacity), weekdays: [...f.weekdays].sort(), isActive: f.active };
    setSaving(true);
    try { win ? await adminPickupApi.updateWindow(win.id, body) : await adminPickupApi.createWindow(body); onSaved(); }
    catch (err) { setErrors(errorsFrom(err, "Could not save the window.")); }
    finally { setSaving(false); }
  };
  const toggleDay = (d: number) => setF((x) => ({ ...x, weekdays: x.weekdays.includes(d) ? x.weekdays.filter((y) => y !== d) : [...x.weekdays, d] }));
  return (
    <Dialog open={open} onClose={onClose} title={win ? "Edit pickup window" : "Add pickup window"}
      description="Times are India time (IST). Capacity is how many pickups can be booked in this window per day."
      footer={<><Button onClick={onClose} disabled={saving}>Cancel</Button><Button variant="primary" loading={saving} onClick={save}>Save window</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        {errors.form && <p role="alert" className="text-xs font-semibold text-red-600">{errors.form}</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Starts" required><input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className={FIELD} /></Field>
          <Field label="Ends" required error={errors.endMinute}><input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} className={cn(FIELD, errors.endMinute && FIELD_ERR)} /></Field>
          <Field label="Capacity" required error={errors.capacity}><input value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} inputMode="numeric" className={cn(FIELD, errors.capacity && FIELD_ERR)} /></Field>
        </div>
        <Field label="Label" hint={`Shown to customers. Default: ${f.start} – ${f.end}`}><input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} maxLength={40} className={FIELD} /></Field>
        <fieldset>
          <legend className="mb-1.5 text-xs font-semibold erp-text-muted">Days</legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <button key={d} type="button" aria-pressed={f.weekdays.includes(i)} onClick={() => toggleDay(i)}
                className={cn("min-h-9 rounded-lg border px-3 text-sm font-semibold", f.weekdays.includes(i) ? "border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300" : "erp-border erp-text-muted")}>{d}</button>
            ))}
          </div>
          {errors.weekdays && <p className="mt-1 text-xs font-semibold text-red-600">{errors.weekdays}</p>}
        </fieldset>
        <SwitchRow title="Active" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
      </form>
    </Dialog>
  );
}

export default function PickupSetupSection() {
  const toast = useToast();
  const [areas, setAreas] = useState<ServiceArea[] | null>(null);
  const [windows, setWindows] = useState<SlotWindow[] | null>(null);
  const [slots, setSlots] = useState<OpenSlot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [areaDialog, setAreaDialog] = useState<{ open: boolean; area: ServiceArea | null }>({ open: false, area: null });
  const [winDialog, setWinDialog] = useState<{ open: boolean; win: SlotWindow | null }>({ open: false, win: null });

  const load = useCallback(async () => {
    try {
      setError(null);
      const [a, w, s] = await Promise.all([adminPickupApi.areas(), adminPickupApi.windows(), adminPickupApi.openSlots()]);
      setAreas(a.areas); setWindows(w.windows); setSlots(s.slots);
    } catch (e) { setError(describeApiError(e).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const saved = (what: string) => { toast.success(`${what} saved`); setAreaDialog({ open: false, area: null }); setWinDialog({ open: false, win: null }); void load(); };

  return (
    <div className="space-y-5">
      <SettingsPanel />
      {error && <div className="erp-card card-shadow"><ErrorState message={error} onRetry={() => void load()} /></div>}

      <Panel title={<span className="flex items-center gap-2"><MapPinned className="h-4 w-4" aria-hidden /> Service areas</span>}
        action={<Button size="sm" icon={Plus} onClick={() => setAreaDialog({ open: true, area: null })}>Add area</Button>}>
        {areas === null && !error && <ListSkeleton rows={2} />}
        {areas?.length === 0 && <EmptyState icon={MapPinned} title="No service areas" message="Until you add one, every shared location is treated as outside the service area." />}
        {!!areas?.length && (
          <ul className="divide-y erp-border">
            {areas.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span><span className="font-semibold erp-text">{a.name}</span> <span className="erp-text-muted">· {a.radiusKm} km around {a.centreLat.toFixed(4)}, {a.centreLng.toFixed(4)}</span></span>
                <span className="flex items-center gap-2">
                  <Badge tone={a.isActive ? "success" : "neutral"} dot>{a.isActive ? "Active" : "Inactive"}</Badge>
                  <Button size="sm" variant="ghost" icon={Pencil} aria-label={`Edit ${a.name}`} onClick={() => setAreaDialog({ open: true, area: a })} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={<span className="flex items-center gap-2"><CalendarClock className="h-4 w-4" aria-hidden /> Pickup windows (IST)</span>}
        action={<Button size="sm" icon={Plus} onClick={() => setWinDialog({ open: true, win: null })}>Add window</Button>}>
        {windows === null && !error && <ListSkeleton rows={2} />}
        {windows?.length === 0 && <EmptyState icon={CalendarClock} title="No pickup windows" message="Customers cannot book a pickup until at least one window is active." />}
        {!!windows?.length && (
          <ul className="divide-y erp-border">
            {windows.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span><span className="font-semibold erp-text">{w.label}</span> <span className="erp-text-muted">· {w.capacity} per day · {w.weekdays.map((d) => DAYS[d]).join(", ")}</span></span>
                <span className="flex items-center gap-2">
                  <Badge tone={w.isActive ? "success" : "neutral"} dot>{w.isActive ? "Active" : "Inactive"}</Badge>
                  <Button size="sm" variant="ghost" icon={Pencil} aria-label={`Edit ${w.label}`} onClick={() => setWinDialog({ open: true, win: w })} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {slots && (
          <div className="mt-4 border-t erp-border pt-3">
            <div className="mb-2 text-xs font-bold uppercase tracking-wide erp-text-faint">What customers would be offered now</div>
            {slots.length === 0 ? <p className="text-sm erp-text-muted">No bookable slots.</p> : (
              <ul className="flex flex-wrap gap-2">{slots.map((s) => <li key={s.id} className="rounded-lg border erp-border px-2.5 py-1 text-xs erp-text">{s.label} <span className="erp-text-faint">· {s.remaining} left</span></li>)}</ul>
            )}
          </div>
        )}
      </Panel>

      <AreaDialog open={areaDialog.open} area={areaDialog.area} onClose={() => setAreaDialog({ open: false, area: null })} onSaved={() => saved("Service area")} />
      <WindowDialog open={winDialog.open} win={winDialog.win} onClose={() => setWinDialog({ open: false, win: null })} onSaved={() => saved("Pickup window")} />
    </div>
  );
}
