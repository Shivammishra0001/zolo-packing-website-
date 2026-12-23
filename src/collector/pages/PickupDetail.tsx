import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Camera, Check, MapPin, Phone, X } from "lucide-react";
import { collectorApi, kgRange, type CollectorPickup, type CompletePickupInput } from "@/lib/api/waste-pickup";
import { fileToUploadPayload } from "@/lib/api/rfq";
import { describeApiError } from "@/lib/api/client";
import { Card, ChoiceTile, Field, GhostButton, inrMinor, NumberInput, PrimaryButton, TextArea, TextInput } from "../../sales/ui";

// One pickup. Offer: accept or decline (no address until accepted). Accepted:
// customer details, map, then completion: weighed quantity, the customer's
// 4-digit code, and proof photos. The collector never types credits or money;
// the server calculates both from the weight and the admin's rule.

const MAX_PROOFS = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const CONDITIONS: { key: NonNullable<CompletePickupInput["condition"]>; label: string }[] = [
  { key: "clean", label: "Clean" }, { key: "mixed", label: "Mixed" }, { key: "damaged", label: "Damp / damaged" }, { key: "contaminated", label: "Dirty" },
];

function Completion({ p, onDone }: { p: CollectorPickup; onDone: (next: CollectorPickup) => void }) {
  const [qty, setQty] = useState("");
  const [code, setCode] = useState("");
  const [condition, setCondition] = useState<CompletePickupInput["condition"]>();
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const qtyOk = /^\d+(\.\d{1,3})?$/.test(qty.trim()) && Number(qty) > 0;
  const codeOk = /^\d{4}$/.test(code);

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    const picked = Array.from(files).filter((f) => f.type.startsWith("image/"));
    const tooBig = picked.find((f) => f.size > MAX_PHOTO_BYTES);
    if (tooBig) { setError(`${tooBig.name} is over 5 MB. Take the photo again at a lower size.`); return; }
    setError(null);
    setPhotos((cur) => [...cur, ...picked].slice(0, MAX_PROOFS));
  };

  const submit = async () => {
    setBusy(true); setError(null);
    try {
      const proofs = await Promise.all(photos.map(fileToUploadPayload));
      onDone(await collectorApi.complete(p.assignmentId, { verifiedQuantity: Number(qty), pickupCode: code, condition, notes: notes.trim() || undefined, proofs }));
    } catch (e) { setError(describeApiError(e).message); }
    finally { setBusy(false); }
  };

  return (
    <Card className="space-y-4">
      <h2 className="text-base font-extrabold text-dark-900">Complete pickup</h2>
      <Field label={`Weighed quantity (${p.unit})`} required hint={`Estimate was ${kgRange(p.estimatedMinGrams, p.estimatedMaxGrams)}. Enter what the scale shows.`}>
        <NumberInput value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0.000" aria-invalid={!!qty && !qtyOk} />
      </Field>
      <Field label="Customer's pickup code" required hint="Ask the customer for the 4-digit code only after weighing, so they agree with the weight.">
        <TextInput value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="one-time-code" placeholder="1234" className="text-center text-xl font-bold tracking-[0.5em]" />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-bold text-dark-800">Condition</legend>
        <div className="grid grid-cols-2 gap-2">
          {CONDITIONS.map((c) => <ChoiceTile key={c.key} selected={condition === c.key} onClick={() => setCondition(condition === c.key ? undefined : c.key)}>{c.label}</ChoiceTile>)}
        </div>
      </fieldset>
      <div>
        <span className="mb-1.5 block text-sm font-bold text-dark-800">Proof photos<span className="ml-0.5 text-red-500">*</span></span>
        <div className="flex flex-wrap gap-2">
          {photos.map((f, i) => (
            <span key={`${f.name}-${i}`} className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-dark-200 bg-white text-[10px] text-dark-500">
              <span className="px-1 text-center">{f.name}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-dark-900/70 text-white"><X className="h-3.5 w-3.5" aria-hidden /></span>
              </button>
            </span>
          ))}
          {photos.length < MAX_PROOFS && (
            <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-dark-300 bg-white text-[11px] font-bold text-dark-500 active:bg-dark-50">
              <Camera className="h-5 w-5" aria-hidden /> Add
              <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
        <p className="mt-1 text-xs text-dark-500">The material on the scale, with the reading visible. Up to {MAX_PROOFS}.</p>
      </div>
      <Field label="Notes" hint="Optional.">
        <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} />
      </Field>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
      <PrimaryButton disabled={busy || !qtyOk || !codeOk || photos.length === 0} onClick={submit}>
        <Check className="h-5 w-5" aria-hidden /> {busy ? "Saving…" : "Confirm collection"}
      </PrimaryButton>
      <p className="text-center text-xs text-dark-500">Rewards are calculated from this weight and approved by Zolo.</p>
    </Card>
  );
}

export default function PickupDetail() {
  const { id = "" } = useParams();
  const [p, setP] = useState<CollectorPickup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setError(null); setP(await collectorApi.pickup(id)); }
    catch (e) { setError(describeApiError(e).message); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const respond = async (accept: boolean) => {
    setBusy(true); setError(null);
    try { setP(await (accept ? collectorApi.accept(id) : collectorApi.decline(id))); }
    catch (e) { setError(describeApiError(e).message); await load(); }
    finally { setBusy(false); }
  };

  const c = p?.customer;
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 pt-5">
      <Link to="/collector" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-dark-600"><ArrowLeft className="h-4 w-4" aria-hidden /> Pickups</Link>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
      {!p && !error && <div className="h-40 animate-pulse rounded-2xl bg-dark-100" />}

      {p && (
        <>
          <Card>
            <p className="font-mono text-sm font-bold text-dark-900">{p.requestNumber}</p>
            <h1 className="mt-1 text-lg font-extrabold text-dark-900">{p.material}</h1>
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-dark-500">Estimated</dt><dd className="font-semibold text-dark-900">{kgRange(p.estimatedMinGrams, p.estimatedMaxGrams)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-dark-500">Slot</dt><dd className="text-right font-semibold text-dark-900">{p.slot}</dd></div>
              {p.distanceKm != null && <div className="flex justify-between gap-3"><dt className="text-dark-500">Distance</dt><dd className="font-semibold text-dark-900">~{p.distanceKm} km by road</dd></div>}
            </dl>
          </Card>

          {p.status === "OFFERED" && (
            <Card className="space-y-3">
              <p className="text-sm text-dark-600">The customer's address is shown after you accept. Answer by {new Date(p.expiresAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}.</p>
              <PrimaryButton disabled={busy} onClick={() => void respond(true)}><Check className="h-5 w-5" aria-hidden /> Accept pickup</PrimaryButton>
              <GhostButton className="w-full" disabled={busy} onClick={() => void respond(false)}>Decline</GhostButton>
            </Card>
          )}

          {c && (
            <Card className="space-y-2">
              <h2 className="text-base font-extrabold text-dark-900">Customer</h2>
              <p className="text-sm font-semibold text-dark-900">{c.name ?? "Customer"}</p>
              <p className="text-sm text-dark-600">{c.address}{c.landmark && <><br /><span className="text-dark-500">Landmark: {c.landmark}</span></>}</p>
              <div className="flex gap-2 pt-1">
                {c.phone && <a href={`tel:${c.phone}`} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-dark-200 bg-white text-sm font-bold text-dark-700"><Phone className="h-4 w-4" aria-hidden /> Call</a>}
                {c.latitude != null && c.longitude != null && (
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${c.latitude},${c.longitude}`} target="_blank" rel="noreferrer noopener" className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-dark-200 bg-white text-sm font-bold text-dark-700">
                    <MapPin className="h-4 w-4" aria-hidden /> Directions
                  </a>
                )}
              </div>
            </Card>
          )}

          {p.status === "ACCEPTED" && <Completion p={p} onDone={setP} />}

          {p.status === "COMPLETED" && (
            <Card className="space-y-1 text-center">
              <Check className="mx-auto h-8 w-8 text-green-600" aria-hidden />
              <p className="text-base font-extrabold text-dark-900">Collected: {p.verifiedQuantity} {p.unit}</p>
              <p className="text-sm text-dark-600">
                {p.calculatedCredits != null && `${p.calculatedCredits} Eco Credits`}
                {p.calculatedCredits != null && p.payoutAmountMinor != null && " · "}
                {p.payoutAmountMinor != null && `${inrMinor(p.payoutAmountMinor)} to the customer`}
              </p>
              <p className="text-xs text-dark-500">{p.requestStatus === "APPROVED" ? "Approved by Zolo." : p.requestStatus === "REJECTED" ? "Not approved by Zolo." : "Waiting for Zolo to approve."}</p>
            </Card>
          )}
        </>
      )}
    </main>
  );
}
