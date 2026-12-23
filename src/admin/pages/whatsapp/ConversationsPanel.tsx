// Admin → WhatsApp → Conversations: every chat with the assistant, who is
// answering it (assistant or a person), the message thread, a staff reply box,
// and Take over / Hand back. A chat handed to a person returns to the
// assistant by itself after `handbackHours` without staff activity. Staff can
// correct an assistant reply; the correction is used only once approved in the
// AI agent tab.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, MessagesSquare, PencilLine, RefreshCw, Send, UserRound } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Badge, Button, SearchInput, Select } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import {
  adminWhatsAppApi, LEAD_STAGE_LABEL, type ConversationDetail, type ConversationList, type ConversationMessage, type ConversationMode, type ConversationRow,
} from "@/lib/api/admin-whatsapp";
import { ConversationLead } from "./ConversationLead";

const THREAD_REFRESH_MS = 15_000;
const MAX_REPLY = 4096;
const MAX_CORRECTION = 4000;

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const phoneLabel = (digits: string) => (digits.startsWith("91") && digits.length === 12 ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`);
const customerName = (c: Pick<ConversationRow, "contactName" | "user" | "phone">) =>
  [c.user?.firstName, c.user?.lastName].filter(Boolean).join(" ") || c.contactName || phoneLabel(c.phone);
const preview = (m: ConversationRow["lastMessage"]) => (m ? m.body?.trim() || `[${m.type}]` : "No messages");

function ModeBadge({ mode }: { mode: ConversationMode }) {
  return mode === "HUMAN"
    ? <Badge tone="warning">Needs a person</Badge>
    : <Badge tone="info">Assistant</Badge>;
}

function ConversationListView({ list, selected, onSelect }: { list: ConversationList; selected: string | null; onSelect: (id: string) => void }) {
  if (!list.rows.length) return <EmptyState icon={MessagesSquare} title="No conversations" message="Nothing matches this filter." />;
  return (
    <ul className="divide-y erp-border-soft" aria-label="Conversations">
      {list.rows.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            onClick={() => onSelect(c.id)}
            aria-current={selected === c.id ? "true" : undefined}
            className={`w-full px-3 py-3 text-left transition-colors hover:erp-surface-2 focus-visible:outline-2 focus-visible:outline-primary-500 ${selected === c.id ? "erp-surface-2" : ""}`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-semibold erp-text">{customerName(c)}</span>
              <ModeBadge mode={c.mode} />
            </span>
            <span className="mt-1 block truncate text-xs erp-text-muted">{preview(c.lastMessage)}</span>
            <span className="mt-1 flex items-center justify-between gap-2 text-xs erp-text-faint">
              <span>{when(c.updatedAt)}</span>
              {c.leadStage !== "NEW_INQUIRY" && <span className="truncate">{LEAD_STAGE_LABEL[c.leadStage]}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function CorrectionForm({ m, onDone }: { m: ConversationMessage; onDone: () => void }) {
  const toast = useToast();
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminWhatsAppApi.correct(m.id, answer.trim());
      toast.success("Correction saved", "Approve it in the AI agent tab before the assistant uses it.");
      onDone();
    } catch (e2) {
      toast.error("Could not save the correction", e2 instanceof Error ? e2.message : undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <label htmlFor={`fix-${m.id}`} className="block text-xs font-semibold erp-text-muted">What should the assistant have said?</label>
      <textarea id={`fix-${m.id}`} className="erp-input w-full" rows={3} maxLength={MAX_CORRECTION} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary" loading={busy} disabled={answer.trim().length < 2}>Save correction</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
      <p className="text-[11px] erp-text-faint">Nothing is sent to the customer.</p>
    </form>
  );
}

function Bubble({ m, onCorrected }: { m: ConversationMessage; onCorrected: () => void }) {
  const [correcting, setCorrecting] = useState(false);
  const inbound = m.direction === "INBOUND";
  const fromAssistant = m.sender === "BOT";
  const who = inbound ? "Customer" : m.sender === "AGENT" ? "Staff" : "Assistant";
  const tone = inbound ? "erp-surface-2 erp-text" : m.sender === "AGENT" ? "bg-primary-500 text-white" : "border erp-border erp-surface erp-text";
  return (
    <li className={`flex ${inbound ? "justify-start" : "justify-end"}`}>
      <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${tone}`}>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.body?.trim() || `[${m.type}]`}</p>
        <p className={`mt-1 flex flex-wrap items-center gap-x-2 text-[11px] ${m.sender === "AGENT" && !inbound ? "text-white/80" : "erp-text-faint"}`}>
          <span>{who} · {when(m.createdAt)}{m.status === "failed" ? ` · failed${m.error ? `: ${m.error}` : ""}` : ""}</span>
          {fromAssistant && m.correction && <span>{m.correction.approved ? "Correction approved" : "Correction waiting for approval"}</span>}
          {fromAssistant && !m.correction && !correcting && (
            <button type="button" className="inline-flex items-center gap-1 underline-offset-2 hover:underline" onClick={() => setCorrecting(true)}>
              <PencilLine className="h-3 w-3" aria-hidden /> Correct
            </button>
          )}
        </p>
        {correcting && <CorrectionForm m={m} onDone={() => { setCorrecting(false); onCorrected(); }} />}
      </div>
    </li>
  );
}

function Thread({ id, onChanged }: { id: string; onChanged: () => void }) {
  const toast = useToast();
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"mode" | "reply" | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  const load = useCallback(() => {
    adminWhatsAppApi.conversation(id).then((d) => { setDetail(d); setErr(null); })
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load the conversation."));
  }, [id]);

  useEffect(() => {
    setDetail(null);
    setDraft("");
    load();
    const timer = window.setInterval(load, THREAD_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const lastId = detail?.messages.at(-1)?.id;
  // Keep the newest message in view: scroll the list itself, never the page.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId]);

  const setMode = async (mode: ConversationMode) => {
    setBusy("mode");
    try {
      await adminWhatsAppApi.setMode(id, mode);
      toast.success(mode === "BOT" ? "Handed back to the assistant" : "You have taken over", mode === "BOT" ? "The assistant answers this customer's next message." : "The assistant stays silent until you hand it back.");
      load();
      onChanged();
    } catch (e) {
      toast.error("Could not change who answers", e instanceof Error ? e.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy("reply");
    try {
      const r = await adminWhatsAppApi.reply(id, body);
      if (r.status === "failed") toast.error("WhatsApp did not accept the message", "It is in the thread marked as failed.");
      setDraft("");
      load();
      onChanged();
    } catch (e2) {
      toast.error("Message not sent", e2 instanceof Error ? e2.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  if (err) return <EmptyState icon={MessagesSquare} title="Couldn't load the conversation" message={err} action={<Button onClick={load}>Retry</Button>} />;
  if (!detail) return <div className="p-6 text-center text-sm erp-text-muted">Loading…</div>;

  const human = detail.mode === "HUMAN";
  return (
    <div className="flex min-h-[28rem] min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b erp-border-soft pb-3">
        <div className="min-w-0">
          <p className="truncate font-semibold erp-text">{customerName(detail)}</p>
          <p className="text-xs erp-text-muted">{phoneLabel(detail.phone)}{detail.user?.email ? ` · ${detail.user.email}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeBadge mode={detail.mode} />
          {human
            ? <Button size="sm" variant="primary" icon={Bot} loading={busy === "mode"} onClick={() => setMode("BOT")}>Hand back to assistant</Button>
            : <Button size="sm" icon={UserRound} loading={busy === "mode"} onClick={() => setMode("HUMAN")}>Take over</Button>}
          <Button size="sm" variant="ghost" icon={RefreshCw} onClick={load} aria-label="Refresh conversation" />
        </div>
      </div>

      {human && detail.handbackAt && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200" role="status">
          The assistant is silent while a person handles this chat. With no staff reply, it answers again from {when(detail.handbackAt)}.
        </p>
      )}

      <ConversationLead key={`${detail.id}:${detail.leadStage}:${detail.followUpAt}`} detail={detail} onChanged={() => { load(); onChanged(); }} />

      <ol ref={listRef} className="my-3 flex-1 space-y-2 overflow-y-auto pr-1" style={{ maxHeight: "28rem" }} aria-label="Messages">
        {detail.messages.map((m) => <Bubble key={m.id} m={m} onCorrected={load} />)}
      </ol>

      {detail.windowOpen ? (
        <form onSubmit={send} className="flex items-end gap-2 border-t erp-border-soft pt-3">
          <label htmlFor="wa-reply" className="sr-only">Reply to the customer on WhatsApp</label>
          <textarea
            id="wa-reply"
            className="erp-input min-h-11 w-full"
            rows={2}
            maxLength={MAX_REPLY}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={human ? "Reply as Zolo staff…" : "Replying takes the chat over from the assistant…"}
          />
          <Button type="submit" variant="primary" icon={Send} loading={busy === "reply"} disabled={!draft.trim()}>Send</Button>
        </form>
      ) : (
        <p className="border-t erp-border-soft pt-3 text-xs erp-text-muted">
          The customer's last message is over 24 hours old, so WhatsApp allows only approved templates now. A reply box appears when they write again.
        </p>
      )}
    </div>
  );
}

export function ConversationsPanel({ onChanged }: { onChanged?: () => void }) {
  const [mode, setMode] = useState<"" | ConversationMode>("HUMAN");
  const [search, setSearch] = useState("");
  const [list, setList] = useState<ConversationList | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  const load = useCallback(() => {
    adminWhatsAppApi.conversations({ mode: mode || undefined, search: search.trim() || undefined })
      .then((l) => { setList(l); setErr(null); })
      .catch((e) => setErr(e instanceof Error ? e.message : "Could not load conversations."));
  }, [mode, search]);

  useEffect(() => {
    const t = window.setTimeout(load, search ? 300 : 0); // debounce typing
    return () => window.clearTimeout(t);
  }, [load, search]);

  const changed = () => { load(); onChanged?.(); };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
      <Panel title="Conversations">
        <div className="mb-3 flex flex-col gap-2">
          <Select value={mode} onChange={(v) => setMode(v as "" | ConversationMode)} aria-label="Who is answering">
            <option value="HUMAN">Needs a person</option>
            <option value="BOT">Assistant answering</option>
            <option value="">All conversations</option>
          </Select>
          <SearchInput value={search} onChange={setSearch} placeholder="Name or phone number" aria-label="Search conversations" />
        </div>
        {err ? <EmptyState icon={MessagesSquare} title="Couldn't load conversations" message={err} action={<Button onClick={load}>Retry</Button>} />
          : !list ? <div className="p-6 text-center text-sm erp-text-muted">Loading…</div>
          : <ConversationListView list={list} selected={selected} onSelect={setSelected} />}
        {list && (
          <p className="mt-3 text-xs erp-text-faint">
            A chat handed to a person goes back to the assistant after {list.handbackHours} h with no staff activity.
          </p>
        )}
      </Panel>
      <Panel className="min-w-0">
        {selected ? <Thread id={selected} onChanged={changed} /> : (
          <EmptyState icon={MessagesSquare} title="Choose a conversation" message="Read the chat, reply as staff, or hand it back to the assistant." />
        )}
      </Panel>
    </div>
  );
}
