// Renders the owner-facing preview report (markdown): every template, both
// languages, sample values filled in, category, trigger and validation result.

import { renderPreview } from "./payload.mjs";
import { MODULE_LABELS, READY } from "./registry/index.mjs";
import { validateTemplate } from "./validate.mjs";

const LANGUAGE_LABEL = { en: "English", hi: "Hindi" };

const quote = (text) => text.split("\n").map((l) => `> ${l}`).join("\n");

function renderVersion(t, language) {
  const p = renderPreview(t, language);
  const lines = [`**${LANGUAGE_LABEL[language]}** (\`${language}\`)`, ""];
  const message = [p.header ? `*${p.header}*` : null, p.body, p.footer ? `_${p.footer}_` : null].filter(Boolean).join("\n\n");
  lines.push(quote(message));
  if (p.buttons.length) lines.push("", `Buttons: ${p.buttons.map((b) => `[${b}]`).join(" ")}`);
  return lines.join("\n");
}

function renderTemplate(t, existing) {
  const { errors, warnings } = validateTemplate(t);
  const params = Object.entries(t.params).map(([n, p]) => `\`${n}\` ← ${p.source} (e.g. "${p.example}")`);
  const atMeta = Object.keys(t.languages).map((l) => {
    const r = existing.get(`${t.name}|${l}`);
    return `${l}: ${r ? r.status : "not submitted"}`;
  });
  return [
    `### \`${t.name}\` — ${t.status === READY ? "ready" : "draft (module not built)"}`,
    "",
    `- Category: **${t.category}**${t.requiresMarketingConsent ? " · requires marketing opt-in" : ""}`,
    `- Trigger: ${t.event.key ? `\`${t.event.key}\` — ${t.event.where}` : `none yet — ${t.event.where}`}`,
    `- Variables: ${params.join("; ")}`,
    `- At Meta: ${atMeta.join(", ")}`,
    `- Validation: ${errors.length ? `❌ ${errors.join("; ")}` : "✅ passes"}${warnings.length ? ` · ⚠️ ${warnings.join("; ")}` : ""}`,
    "",
    ...Object.keys(t.languages).flatMap((l) => [renderVersion(t, l), ""]),
  ].join("\n");
}

export function renderReport(templates, existingAtMeta = [], { generatedAt = new Date() } = {}) {
  const existing = new Map(existingAtMeta.map((t) => [`${t.name}|${t.language}`, t]));
  const ready = templates.filter((t) => t.status === READY);
  const rows = Object.keys(MODULE_LABELS).map((m) => {
    const list = templates.filter((t) => t.module === m);
    return `| ${MODULE_LABELS[m]} | ${list.filter((t) => t.status === READY).length} | ${list.filter((t) => t.status !== READY).length} | ${[...new Set(list.map((t) => t.category))].join(", ")} |`;
  });
  const sections = Object.keys(MODULE_LABELS).flatMap((m) => {
    const list = templates.filter((t) => t.module === m);
    return list.length ? [`## ${MODULE_LABELS[m]}`, "", ...list.map((t) => renderTemplate(t, existing))] : [];
  });
  return [
    "# Zolo WhatsApp templates — preview for approval",
    "",
    `Generated ${generatedAt.toISOString()} from \`server/src/services/whatsapp-templates/registry\`. Sample values are illustrative; real messages use the verified record named under Variables.`,
    "",
    `**${templates.length} templates**: ${ready.length} ready (a real event exists in the code) and ${templates.length - ready.length} drafts (module not built — never sent). ${existingAtMeta.length ? `${existingAtMeta.length} template version(s) exist at Meta; their status is shown per template.` : "Nothing has been submitted to Meta."}`,
    "",
    "| Module | Ready | Draft | Category |",
    "|---|---|---|---|",
    ...rows,
    "",
    ...sections,
  ].join("\n");
}
