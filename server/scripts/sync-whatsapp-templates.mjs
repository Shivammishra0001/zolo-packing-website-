#!/usr/bin/env node
// Synchronizes the template registry with Meta (via Kapso). Idempotent:
// a name+language that already exists at Meta is never re-created.
//
//   node --env-file=.env scripts/sync-whatsapp-templates.mjs
//       Dry run (default). Lists the account's templates read-only and shows
//       what would be created. Sends nothing.
//   ... --report ../docs/WHATSAPP-TEMPLATES.md
//       Also writes the owner preview report.
//   ... --submit --only zolo_order_received,zolo_order_confirmed
//       Submits ONLY the named, validated, ready templates for Meta review.
//       --only is mandatory with --submit, so nothing is ever sent in bulk
//       by accident.
//   ... --store
//       Saves Meta's current review status of every version into the
//       WhatsAppTemplate table (the database in DATABASE_URL). Never changes
//       the admin's enabled switches.

import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";

import { createTemplate, findBusinessAccountId, listTemplates } from "../src/services/whatsapp-templates/kapso-templates.mjs";
import { TEMPLATES } from "../src/services/whatsapp-templates/registry/index.mjs";
import { renderReport } from "../src/services/whatsapp-templates/report.mjs";
import { storeTemplateStatuses } from "../src/services/whatsapp-templates/store.mjs";
import { ACTIONS, planSync, summarize } from "../src/services/whatsapp-templates/sync.mjs";

const { values: args } = parseArgs({
  options: {
    submit: { type: "boolean", default: false },
    only: { type: "string" },
    report: { type: "string" },
    offline: { type: "boolean", default: false },
    store: { type: "boolean", default: false },
  },
});

function selection() {
  if (!args.only) return null;
  const names = new Set(args.only.split(",").map((s) => s.trim()).filter(Boolean));
  const unknown = [...names].filter((n) => !TEMPLATES.some((t) => t.name === n));
  if (unknown.length) throw new Error(`Unknown template name(s): ${unknown.join(", ")}`);
  return names;
}

function printPlan(rows) {
  for (const r of rows) {
    const extra = r.action === ACTIONS.EXISTS ? ` (${r.metaStatus}${r.rejectedReason && r.rejectedReason !== "NONE" ? `: ${r.rejectedReason}` : ""})` : r.errors ? ` — ${r.errors.join("; ")}` : "";
    console.log(`${r.action.padEnd(13)} ${r.name} [${r.language}] ${r.category}${extra}`);
  }
  console.log("\nSummary:", summarize(rows));
}

async function submit(wabaId, rows) {
  const toCreate = rows.filter((r) => r.action === ACTIONS.CREATE);
  for (const r of toCreate) {
    try {
      const res = await createTemplate(wabaId, r.payload);
      console.log(`submitted ${r.name} [${r.language}] → id ${res.id}, status ${res.status}`);
    } catch (e) {
      console.error(`FAILED   ${r.name} [${r.language}]: ${e.message}`);
      process.exitCode = 1;
    }
  }
}

async function main() {
  if (args.submit && !args.only) throw new Error("--submit requires --only <template names>; bulk submission is not allowed");
  const only = selection();

  let wabaId = null;
  let existing = [];
  if (!args.offline) {
    wabaId = await findBusinessAccountId();
    existing = await listTemplates(wabaId);
    console.log(`WhatsApp Business Account ${wabaId}: ${existing.length} template version(s) already exist.\n`);
  }

  const rows = planSync(TEMPLATES, existing, { only });
  printPlan(rows);

  if (args.report) {
    await writeFile(args.report, renderReport(TEMPLATES, existing));
    console.log(`\nPreview report written to ${args.report}`);
  }

  if (args.submit) {
    if (args.offline) throw new Error("--submit cannot be combined with --offline");
    await submit(wabaId, rows);
  } else {
    console.log("\nDry run: nothing was submitted.");
  }

  if (args.store) {
    if (args.offline) throw new Error("--store cannot be combined with --offline");
    const latest = args.submit ? await listTemplates(wabaId) : existing;
    const { versions } = await storeTemplateStatuses(latest);
    console.log(`Stored the Meta status of ${versions} template version(s).`);
  }
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (args.store) {
      const { prisma } = await import("../src/lib/prisma.mjs");
      await prisma.$disconnect();
    }
  });
