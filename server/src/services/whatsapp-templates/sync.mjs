// Pure planning for template synchronization: compares the registry with what
// already exists at Meta and decides, per name+language, what would happen.
// No I/O here, so the plan is testable and the dry run is exactly what a real
// submission would do.

import { createPayload } from "./payload.mjs";
import { DRAFT } from "./registry/index.mjs";
import { validateTemplate } from "./validate.mjs";

export const ACTIONS = Object.freeze({
  CREATE: "create",
  EXISTS: "exists",
  DRAFT: "skip_draft",
  NOT_SELECTED: "not_selected",
  INVALID: "invalid",
});

const keyOf = (name, language) => `${name}|${language}`;

/**
 * @param templates registry entries
 * @param existing  templates already at Meta ({name, language, status, id, rejected_reason})
 * @param only      optional Set of template names chosen for submission; null = all ready ones
 */
export function planSync(templates, existing, { only = null } = {}) {
  const atMeta = new Map(existing.map((t) => [keyOf(t.name, t.language), t]));
  const rows = [];
  for (const t of templates) {
    const { errors } = validateTemplate(t);
    for (const language of Object.keys(t.languages)) {
      const remote = atMeta.get(keyOf(t.name, language));
      const base = { key: t.key, module: t.module, name: t.name, language, category: t.category, templateStatus: t.status };
      if (remote) {
        rows.push({ ...base, action: ACTIONS.EXISTS, metaId: remote.id ?? null, metaStatus: remote.status ?? null, rejectedReason: remote.rejected_reason ?? null });
      } else if (errors.length) {
        rows.push({ ...base, action: ACTIONS.INVALID, errors });
      } else if (t.status === DRAFT) {
        rows.push({ ...base, action: ACTIONS.DRAFT });
      } else if (only && !only.has(t.name)) {
        rows.push({ ...base, action: ACTIONS.NOT_SELECTED });
      } else {
        rows.push({ ...base, action: ACTIONS.CREATE, payload: createPayload(t, language) });
      }
    }
  }
  return rows;
}

export function summarize(rows) {
  return rows.reduce((acc, r) => ({ ...acc, [r.action]: (acc[r.action] ?? 0) + 1 }), {});
}
