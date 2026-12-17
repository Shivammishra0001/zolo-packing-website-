import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { Check, Send } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "../UI";
import { INDIAN_STATES } from "@/lib/auth/constants";
import { ApiError } from "@/lib/api/client";
import { applicationsApi, type PartnerEnquiryInput, type PartnerType } from "@/lib/api/marketplace";
import { PARTNERS } from "./content";
import { Reveal, SectionHead } from "./shared";

// Must match PARTNER_TYPES / CONTRIBUTIONS in server/src/services/startup-hand.mjs
// (the service file keeps its original name; the API contract is unchanged)
// (the server rejects anything else).
const TYPE_OPTIONS: { key: PartnerType; label: string }[] = [
  { key: "MENTOR", label: "Mentor" },
  { key: "MANUFACTURER", label: "Manufacturer" },
  { key: "DESIGNER", label: "Designer" },
  { key: "NGO", label: "NGO" },
  { key: "TRAINING_INSTITUTION", label: "Training institution" },
  { key: "CORPORATE_SPONSOR", label: "Corporate sponsor (CSR)" },
  { key: "RESOURCE_PROVIDER", label: "Resource provider" },
  { key: "EXPORT_PARTNER", label: "Export partner" },
  { key: "INDIVIDUAL_SPONSOR", label: "Individual sponsor" },
];
const CONTRIBUTIONS: { key: string; label: string }[] = [
  { key: "mentoring", label: "Mentoring" },
  { key: "training", label: "Training" },
  { key: "design", label: "Design" },
  { key: "manufacturing", label: "Manufacturing" },
  { key: "equipment_materials", label: "Equipment or materials" },
  { key: "sponsorship", label: "Sponsoring a requirement" },
  { key: "market_access", label: "Market access" },
  { key: "export", label: "Export" },
  { key: "outreach", label: "Community outreach" },
];

const empty: PartnerEnquiryInput = {
  partnerType: "MENTOR", organisationName: "", contactName: "", email: "", phone: "", city: "", state: "", message: "", contributions: [], consent: false, website: "",
};
const isPartnerType = (v: string | null): v is PartnerType => TYPE_OPTIONS.some((o) => o.key === v);

/* Who can partner and how, plus the one partnership / sponsor enquiry form.
   `/marketplace/partner?partner=TYPE` preselects the type (Helping Hand CTAs). */
export function PartnerForm() {
  const location = useLocation();
  const formRef = useRef<HTMLFormElement>(null);
  const [form, setForm] = useState<PartnerEnquiryInput>(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<{ status: "idle" | "sending" | "sent" | "error"; message?: string; number?: string }>({ status: "idle" });

  useEffect(() => {
    const type = new URLSearchParams(location.search).get("partner");
    if (isPartnerType(type)) {
      setForm((f) => ({
        ...f, partnerType: type,
        contributions: type === "INDIVIDUAL_SPONSOR" || type === "CORPORATE_SPONSOR" ? Array.from(new Set([...f.contributions, "sponsorship"])) : f.contributions,
      }));
    }
  }, [location.search]);

  const set = <K extends keyof PartnerEnquiryInput>(k: K, v: PartnerEnquiryInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => { const { [k as string]: _drop, ...rest } = e; return rest; });
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (form.contactName.trim().length < 2) e.contactName = "Enter your name";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = "Enter a valid email address, for example name@example.com";
    if (form.phone && !/^(?:\+91[-\s]?|91|0)?[6-9]\d{9}$/.test(form.phone.replace(/\s/g, ""))) e.phone = "Enter a 10-digit Indian mobile number";
    if (form.message.trim().length < 10) e.message = "Tell us in a sentence or two how you would like to help";
    if (!form.consent) e.consent = "Please agree so we can contact you";
    return e;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus(), 0);
      return;
    }
    setState({ status: "sending" });
    try {
      const r = await applicationsApi.partnerEnquiry({ ...form, email: form.email.trim(), contactName: form.contactName.trim(), message: form.message.trim() });
      setState({ status: "sent", number: r.enquiryNumber });
      setForm({ ...empty, partnerType: form.partnerType });
    } catch (err) {
      if (err instanceof ApiError && err.issues?.length) {
        setErrors(Object.fromEntries(err.issues.map((i) => [i.path.split(".")[0], i.message])));
        setState({ status: "idle" });
      } else {
        setState({ status: "error", message: err instanceof Error ? err.message : "Something went wrong. Please try again." });
      }
    }
  };

  return (
    <section id="partner" className="scroll-mt-20 bg-white py-9 lg:py-10" aria-labelledby="z4-partners-title">
      <div className="shell">
        <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <div>
            <SectionHead id="z4-partners-title" align="left" eyebrow={PARTNERS.eyebrow} title={PARTNERS.title} body={PARTNERS.body} />
            <Reveal>
              <dl className="mt-8 grid gap-x-8 sm:grid-cols-2">
                {PARTNERS.types.map((t) => (
                  <div key={t.key} className="border-t border-dark-200 py-4">
                    <dt className="text-base font-bold text-dark-900">{t.name}</dt>
                    <dd className="mt-1 text-[15px] leading-relaxed text-dark-600">{t.how}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 max-w-prose text-sm leading-relaxed text-dark-500">{PARTNERS.disclaimer}</p>
            </Reveal>
          </div>

          <Reveal>
            <form ref={formRef} onSubmit={submit} noValidate className="rounded-[18px] border border-dark-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="z4-partner-form-title">
              <h3 id="z4-partner-form-title" className="h3 text-dark-900">{PARTNERS.formTitle}</h3>
              <p className="mt-1 text-[15px] text-dark-600">{PARTNERS.formIntro}</p>

              {state.status === "sent" ? (
                <div role="status" className="mt-5 rounded-card border border-green-200 bg-green-50 p-4 text-[15px] text-green-800">
                  <p className="flex items-center gap-2 font-bold"><Check className="h-4 w-4" aria-hidden /> Thank you. Your enquiry is with us.</p>
                  {state.number && <p className="mt-1">Your reference is <span className="font-mono font-semibold">{state.number}</span>. A coordinator will reply by email.</p>}
                  <button type="button" onClick={() => setState({ status: "idle" })} className="mt-3 min-h-11 text-[15px] font-bold text-green-700 underline">Send another enquiry</button>
                </div>
              ) : (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field label="I am a" htmlFor="pe-type" className="sm:col-span-2">
                    <Select id="pe-type" value={form.partnerType} onChange={(e) => set("partnerType", e.target.value as PartnerType)}>
                      {TYPE_OPTIONS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </Select>
                  </Field>
                  <Field label="Your name" htmlFor="pe-name" required error={errors.contactName}>
                    <Input id="pe-name" value={form.contactName} onChange={(e) => set("contactName", e.target.value)} autoComplete="name" aria-invalid={Boolean(errors.contactName)} />
                  </Field>
                  <Field label="Organisation" htmlFor="pe-org" hint="Optional">
                    <Input id="pe-org" value={form.organisationName} onChange={(e) => set("organisationName", e.target.value)} autoComplete="organization" />
                  </Field>
                  <Field label="Email" htmlFor="pe-email" required error={errors.email}>
                    <Input id="pe-email" type="email" inputMode="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" aria-invalid={Boolean(errors.email)} />
                  </Field>
                  <Field label="Mobile" htmlFor="pe-phone" hint="Optional" error={errors.phone}>
                    <Input id="pe-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" aria-invalid={Boolean(errors.phone)} />
                  </Field>
                  <Field label="City" htmlFor="pe-city" hint="Optional">
                    <Input id="pe-city" value={form.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" />
                  </Field>
                  <Field label="State" htmlFor="pe-state" hint="Optional">
                    <Select id="pe-state" value={form.state} onChange={(e) => set("state", e.target.value)} autoComplete="address-level1">
                      <option value="">Choose a state</option>
                      {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </Select>
                  </Field>
                  <fieldset className="sm:col-span-2">
                    <legend className="mb-2 text-sm font-semibold text-dark-800">How would you like to help? <span className="font-normal text-dark-500">Choose any</span></legend>
                    <div className="flex flex-wrap gap-2">
                      {CONTRIBUTIONS.map((c) => {
                        const on = form.contributions.includes(c.key);
                        return (
                          <button
                            key={c.key} type="button" aria-pressed={on}
                            onClick={() => set("contributions", on ? form.contributions.filter((x) => x !== c.key) : [...form.contributions, c.key])}
                            className={`chip !h-11 ${on ? "chip-active" : ""}`}
                          >
                            {on && <Check className="h-3.5 w-3.5" aria-hidden />}{c.label}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                  <Field label="Message" htmlFor="pe-message" required error={errors.message} className="sm:col-span-2">
                    <Textarea id="pe-message" rows={4} value={form.message} onChange={(e) => set("message", e.target.value)} aria-invalid={Boolean(errors.message)} />
                  </Field>
                  {/* Honeypot — hidden from people and assistive tech; bots fill it. */}
                  <div className="hidden" aria-hidden>
                    <label htmlFor="pe-website">Website</label>
                    <input id="pe-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set("website", e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="flex min-h-11 items-start gap-3 text-[15px] text-dark-700">
                      <input type="checkbox" checked={form.consent} onChange={(e) => set("consent", e.target.checked)} aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? "pe-consent-err" : undefined} className="mt-1 h-5 w-5 shrink-0 accent-green-600" />
                      <span>I agree that Zolo may contact me about this enquiry. My details are used for nothing else.</span>
                    </label>
                    {errors.consent && <p id="pe-consent-err" className="mt-1 text-sm font-semibold text-red-600">{errors.consent}</p>}
                  </div>
                  {state.status === "error" && <p role="alert" className="text-[15px] font-semibold text-red-600 sm:col-span-2">{state.message}</p>}
                  <div className="sm:col-span-2">
                    <Button type="submit" variant="green" disabled={state.status === "sending"} className="w-full sm:w-auto">
                      <Send className="h-4 w-4" aria-hidden /> {state.status === "sending" ? "Sending…" : PARTNERS.cta}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
