// Admin → WhatsApp → AI agent: performance, the versioned behaviour settings
// (instructions, sales policy, escalation rules) with rollback, the
// corrections waiting for approval, and the knowledge the assistant may quote.
// Each block loads on its own, so one failing request does not hide the rest.
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Bot } from "lucide-react";
import { Button } from "../../components/ui";
import { EmptyState, Panel } from "../../components/Panel";
import { adminWhatsAppApi, type AgentConfig, type KnowledgeEntry } from "@/lib/api/admin-whatsapp";
import { AgentMetricsSection } from "./AgentMetricsSection";
import { AgentConfigSection } from "./AgentConfigSection";
import { AgentVersionsSection } from "./AgentVersionsSection";
import { AgentCorrectionsSection } from "./AgentCorrectionsSection";
import { AgentKnowledgeSection } from "./AgentKnowledgeSection";

const Loading = () => <Panel><div className="p-6 text-center text-sm erp-text-muted">Loading…</div></Panel>;

function useAgentConfig() {
  const [config, setConfig] = useState<AgentConfig | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    adminWhatsAppApi.agent().then(setConfig).catch((e) => setErr(e instanceof Error ? e.message : "Could not load the assistant's settings."));
  }, []);
  useEffect(load, [load]);
  return { config, setConfig, err, load };
}

function useKnowledge() {
  const [entries, setEntries] = useState<KnowledgeEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    adminWhatsAppApi.knowledge().then(setEntries).catch((e) => setErr(e instanceof Error ? e.message : "Could not load the assistant's knowledge."));
  }, []);
  useEffect(load, [load]);
  const save = useCallback((row: KnowledgeEntry) => setEntries((list) => {
    const rows = list ?? [];
    return rows.some((e) => e.id === row.id) ? rows.map((e) => (e.id === row.id ? row : e)) : [row, ...rows];
  }), []);
  const remove = useCallback((id: string) => setEntries((list) => (list ?? []).filter((e) => e.id !== id)), []);
  return { entries, err, load, save, remove };
}

export function AgentPanel() {
  const agent = useAgentConfig();
  const knowledge = useKnowledge();

  return (
    <div className="space-y-4">
      <AgentMetricsSection />

      {agent.err ? (
        <Panel><EmptyState icon={Bot} title="Couldn't load the assistant's settings" message={agent.err} action={<Button onClick={agent.load}>Retry</Button>} /></Panel>
      ) : !agent.config ? <Loading /> : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {/* Remount on every publish/rollback so the draft starts from what is live. */}
          <AgentConfigSection key={agent.config.active.version ?? "default"} config={agent.config} onPublished={agent.setConfig} />
          <AgentVersionsSection config={agent.config} onActivated={agent.setConfig} />
        </div>
      )}

      {knowledge.err ? (
        <Panel><EmptyState icon={BookOpen} title="Couldn't load knowledge and corrections" message={knowledge.err} action={<Button onClick={knowledge.load}>Retry</Button>} /></Panel>
      ) : !knowledge.entries ? <Loading /> : (
        <>
          <AgentCorrectionsSection entries={knowledge.entries} onSaved={knowledge.save} onRemoved={knowledge.remove} />
          <AgentKnowledgeSection entries={knowledge.entries} onSaved={knowledge.save} />
        </>
      )}
    </div>
  );
}
