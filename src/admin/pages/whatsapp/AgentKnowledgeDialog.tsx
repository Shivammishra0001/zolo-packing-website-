// Create or edit a business fact or an FAQ the assistant may quote. The kind
// is chosen once, on create; an FAQ needs the customer question as well as
// the approved answer. Limits mirror the server's.
import { useState, type FormEvent } from "react";
import { Save } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Button, Dialog } from "../../components/ui";
import { adminWhatsAppApi, type KnowledgeEntry } from "@/lib/api/admin-whatsapp";
import { CharCount, FieldError, errorText } from "./AgentShared";

const TITLE = { min: 3, max: 120 };
const QUESTION = { min: 3, max: 1000 };
const CONTENT = { min: 10, max: 4000 };

type EditableKind = "FACT" | "FAQ";
interface Form { kind: EditableKind; title: string; question: string; content: string; active: boolean }
type Errors = Partial<Record<"title" | "question" | "content", string>>;

const formFrom = (entry: KnowledgeEntry | null): Form => ({
  kind: entry?.kind === "FAQ" ? "FAQ" : "FACT",
  title: entry?.title ?? "",
  question: entry?.question ?? "",
  content: entry?.content ?? "",
  active: entry?.active ?? true,
});

const lengthError = (value: string, { min, max }: { min: number; max: number }, what: string) =>
  value.length < min ? `${what} needs at least ${min} characters.` : value.length > max ? `${what} can be at most ${max} characters.` : undefined;

function validate(f: Form): Errors {
  const errors: Errors = {
    title: lengthError(f.title.trim(), TITLE, "The title"),
    question: f.kind === "FAQ" ? lengthError(f.question.trim(), QUESTION, "The question") : undefined,
    content: lengthError(f.content.trim(), CONTENT, f.kind === "FAQ" ? "The answer" : "The information"),
  };
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) as Errors;
}

export function AgentKnowledgeDialog({ entry, onClose, onSaved }: { entry: KnowledgeEntry | null; onClose: () => void; onSaved: (row: KnowledgeEntry) => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => formFrom(entry));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const editing = entry !== null;
  const faq = form.kind === "FAQ";

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const found = validate(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    const title = form.title.trim();
    const content = form.content.trim();
    const question = faq ? form.question.trim() : null;
    setBusy(true);
    try {
      const row = editing
        ? await adminWhatsAppApi.updateKnowledge(entry.id, { title, content, ...(faq ? { question } : {}) })
        : await adminWhatsAppApi.createKnowledge({ title, kind: form.kind, question, content, active: form.active });
      toast.success(editing ? "Entry updated" : "Entry added", form.active ? "The assistant can use it from the next message." : "It stays off until you turn it on.");
      onSaved(row);
    } catch (e2) {
      toast.error("Could not save the entry", errorText(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={() => !busy && onClose()}
      title={editing ? `Edit ${faq ? "FAQ" : "business information"}` : "Add knowledge"}
      description="Only verified business information. The assistant quotes it to customers as fact."
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" icon={Save} loading={busy} type="submit" form="agent-knowledge-form">{editing ? "Save changes" : "Add entry"}</Button>
        </>
      }
    >
      <form id="agent-knowledge-form" onSubmit={save} className="space-y-4" noValidate>
        {!editing && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold erp-text">Type</legend>
            <div className="flex flex-wrap gap-4">
              {([["FACT", "Business information"], ["FAQ", "FAQ"]] as const).map(([value, label]) => (
                <label key={value} className="flex min-h-9 items-center gap-2 text-sm erp-text">
                  <input type="radio" name="agent-knowledge-kind" className="h-4 w-4 accent-primary-500" checked={form.kind === value} onChange={() => set({ kind: value })} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div>
          <div className="flex items-end justify-between gap-2">
            <label htmlFor="kn-title" className="text-sm font-semibold erp-text">Title</label>
            <CharCount value={form.title} max={TITLE.max} />
          </div>
          <input id="kn-title" className="erp-input mt-1.5 w-full" value={form.title} placeholder={faq ? "e.g. Minimum order for printed boxes" : "e.g. Delivery areas"}
            aria-invalid={errors.title ? true : undefined} aria-describedby="kn-title-error" onChange={(e) => set({ title: e.target.value })} />
          <FieldError id="kn-title-error" message={errors.title} />
        </div>
        {faq && (
          <div>
            <div className="flex items-end justify-between gap-2">
              <label htmlFor="kn-question" className="text-sm font-semibold erp-text">Customer question</label>
              <CharCount value={form.question} max={QUESTION.max} />
            </div>
            <textarea id="kn-question" rows={2} className="erp-input mt-1.5 w-full" value={form.question}
              aria-invalid={errors.question ? true : undefined} aria-describedby="kn-question-error" onChange={(e) => set({ question: e.target.value })} />
            <FieldError id="kn-question-error" message={errors.question} />
          </div>
        )}
        <div>
          <div className="flex items-end justify-between gap-2">
            <label htmlFor="kn-content" className="text-sm font-semibold erp-text">{faq ? "Approved answer" : "Information"}</label>
            <CharCount value={form.content} max={CONTENT.max} />
          </div>
          <textarea id="kn-content" rows={7} className="erp-input mt-1.5 w-full" value={form.content}
            aria-invalid={errors.content ? true : undefined} aria-describedby="kn-content-error" onChange={(e) => set({ content: e.target.value })} />
          <FieldError id="kn-content-error" message={errors.content} />
        </div>
        {!editing && (
          <label className="flex items-center gap-2 text-sm erp-text">
            <input type="checkbox" className="h-4 w-4 accent-primary-500" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
            The assistant may use it now
          </label>
        )}
      </form>
    </Dialog>
  );
}
