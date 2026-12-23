// Admin → WhatsApp → AI agent → Behaviour: the assistant's instructions, the
// sales policy (the only discounts or terms it may mention) and the
// escalation rules. Publishing creates a new immutable version and makes it
// live; only the fields that changed are sent, the rest keep their value.
// The parent remounts this form (key = active version) after every publish or
// rollback, so its draft always starts from what is live.
import { useMemo, useState } from "react";
import { RotateCcw, Upload } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Button } from "../../components/ui";
import { Panel } from "../../components/Panel";
import { adminWhatsAppApi, type AgentConfig, type EscalationRules, type PublishAgentVersion, type TicketCategory } from "@/lib/api/admin-whatsapp";
import { CATEGORY_LABEL, CharCount, FieldError, errorText } from "./AgentShared";

const MAX_TEXT = 4000;
const MAX_NOTE = 200;
const MAX_KEYWORDS = 60;
const KEYWORD_MIN = 2;
const KEYWORD_MAX = 60;

interface Draft { instructions: string; salesPolicy: string; categories: TicketCategory[]; keywords: string; discountRequests: boolean; note: string }

const draftFrom = (active: AgentConfig["active"]): Draft => ({
  instructions: active.instructions ?? "",
  salesPolicy: active.salesPolicy ?? "",
  categories: active.escalation.categories,
  keywords: active.escalation.keywords.join("\n"),
  discountRequests: active.escalation.discountRequests,
  note: "",
});

/** One keyword per line, trimmed, blank lines dropped, duplicates (any case) removed. */
function parseKeywords(text: string): string[] {
  const seen = new Set<string>();
  return text.split("\n").map((k) => k.trim()).filter((k) => {
    const key = k.toLowerCase();
    if (!k || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function keywordProblem(keywords: string[]): string | null {
  if (keywords.length > MAX_KEYWORDS) return `At most ${MAX_KEYWORDS} keywords (you have ${keywords.length}).`;
  const bad = keywords.find((k) => k.length < KEYWORD_MIN || k.length > KEYWORD_MAX);
  return bad ? `Each keyword must be ${KEYWORD_MIN}–${KEYWORD_MAX} characters: "${bad.slice(0, 30)}".` : null;
}

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
const orNull = (s: string) => s.trim() || null;

/** Only what differs from the live version; omitted fields keep their current value. */
function changesFrom(draft: Draft, active: AgentConfig["active"], order: TicketCategory[]): PublishAgentVersion {
  const keywords = parseKeywords(draft.keywords);
  const escalation: EscalationRules = { categories: order.filter((c) => draft.categories.includes(c)), keywords, discountRequests: draft.discountRequests };
  const live = active.escalation;
  const escalationChanged = !sameSet(escalation.categories, live.categories) || !sameSet(keywords, live.keywords) || escalation.discountRequests !== live.discountRequests;
  return {
    ...(orNull(draft.instructions) !== (active.instructions?.trim() || null) ? { instructions: orNull(draft.instructions) } : {}),
    ...(orNull(draft.salesPolicy) !== (active.salesPolicy?.trim() || null) ? { salesPolicy: orNull(draft.salesPolicy) } : {}),
    ...(escalationChanged ? { escalation } : {}),
  };
}

function TextArea({ id, label, hint, value, onChange, placeholder }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <div className="flex items-end justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold erp-text">{label}</label>
        <CharCount value={value} max={MAX_TEXT} />
      </div>
      <p id={`${id}-hint`} className="mb-1.5 text-xs erp-text-muted">{hint}</p>
      <textarea id={id} aria-describedby={`${id}-hint`} className="erp-input w-full" rows={6} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function EscalationFields({ draft, set, categories, defaults, keywordError }: {
  draft: Draft; set: (patch: Partial<Draft>) => void; categories: TicketCategory[]; defaults: EscalationRules; keywordError: string | null;
}) {
  const toggle = (c: TicketCategory) =>
    set({ categories: draft.categories.includes(c) ? draft.categories.filter((x) => x !== c) : [...draft.categories, c] });
  const useDefaults = () => set({ categories: defaults.categories, keywords: defaults.keywords.join("\n"), discountRequests: defaults.discountRequests });
  return (
    <fieldset className="space-y-4 rounded-lg border erp-border p-3 sm:p-4">
      <legend className="px-1 text-sm font-semibold erp-text">Always hand to a person</legend>
      <div>
        <p className="mb-2 text-xs erp-text-muted">A support ticket in these categories goes to the team instead of being answered by the assistant.</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => (
            <label key={c} className="flex min-h-9 items-center gap-2 text-sm erp-text">
              <input type="checkbox" className="h-4 w-4 accent-primary-500" checked={draft.categories.includes(c)} onChange={() => toggle(c)} />
              {CATEGORY_LABEL[c] ?? c}
            </label>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="agent-keywords" className="text-sm font-semibold erp-text">Keywords</label>
        <p id="agent-keywords-hint" className="mb-1.5 text-xs erp-text-muted">One per line, any language. A customer message containing one is handed over. Up to {MAX_KEYWORDS}.</p>
        <textarea
          id="agent-keywords" rows={6} className="erp-input w-full font-mono text-xs" value={draft.keywords}
          aria-describedby="agent-keywords-hint agent-keywords-error" aria-invalid={keywordError ? true : undefined}
          onChange={(e) => set({ keywords: e.target.value })}
        />
        <FieldError id="agent-keywords-error" message={keywordError} />
      </div>
      <label className="flex items-start gap-2 text-sm erp-text">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary-500" checked={draft.discountRequests} onChange={(e) => set({ discountRequests: e.target.checked })} />
        Send explicit discount requests to the sales team
      </label>
      <Button size="sm" variant="ghost" icon={RotateCcw} onClick={useDefaults}>Use the default rules</Button>
    </fieldset>
  );
}

export function AgentConfigSection({ config, onPublished }: { config: AgentConfig; onPublished: (next: AgentConfig) => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(() => draftFrom(config.active));
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const changes = useMemo(() => changesFrom(draft, config.active, config.ticketCategories), [draft, config]);
  const keywordError = keywordProblem(parseKeywords(draft.keywords));
  const tooLong = draft.instructions.length > MAX_TEXT || draft.salesPolicy.length > MAX_TEXT || draft.note.length > MAX_NOTE;
  const dirty = Object.keys(changes).length > 0;

  const publish = async () => {
    setBusy(true);
    try {
      const next = await adminWhatsAppApi.publishAgent({ ...changes, note: orNull(draft.note) });
      toast.success(`Version ${next.active.version ?? ""} is live`, "The assistant uses it from the next customer message.");
      onPublished(next);
    } catch (e) {
      toast.error("Could not publish", errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={<span>Behaviour {config.active.version != null && <span className="font-normal erp-text-muted">· version {config.active.version} live</span>}</span>}>
      <div className="space-y-5">
        <TextArea
          id="agent-instructions" label="Instructions" value={draft.instructions} onChange={(v) => set({ instructions: v })}
          hint="Extra guidance on tone and approach, added to the assistant's built-in rules. It cannot override pricing, stock or safety checks."
        />
        <TextArea
          id="agent-sales-policy" label="Sales policy" value={draft.salesPolicy} onChange={(v) => set({ salesPolicy: v })}
          hint="The only discounts or terms the assistant may mention. Leave empty and it offers none."
        />
        <EscalationFields draft={draft} set={set} categories={config.ticketCategories} defaults={config.defaults.escalation} keywordError={keywordError} />
        <div>
          <div className="flex items-end justify-between gap-2">
            <label htmlFor="agent-note" className="text-sm font-semibold erp-text">Version note <span className="font-normal erp-text-faint">(optional)</span></label>
            <CharCount value={draft.note} max={MAX_NOTE} />
          </div>
          <input id="agent-note" className="erp-input mt-1.5 w-full" value={draft.note} placeholder="What changed and why" onChange={(e) => set({ note: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t erp-border-soft pt-4">
          <Button variant="primary" icon={Upload} loading={busy} disabled={!dirty || Boolean(keywordError) || tooLong} onClick={publish}>Publish new version</Button>
          <Button variant="ghost" disabled={busy || (!dirty && !draft.note)} onClick={() => setDraft(draftFrom(config.active))}>Discard changes</Button>
          <span className="text-xs erp-text-muted">{dirty ? "Unpublished changes." : "No changes from the live version."}</span>
        </div>
      </div>
    </Panel>
  );
}
