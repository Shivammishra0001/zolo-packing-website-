// Minimal Kapso client for template management. Reads credentials from the
// server environment only and never logs them. Listing is read-only;
// createTemplate() is the only call that changes anything at Meta, and only
// scripts/sync-whatsapp-templates.mjs calls it, behind --submit.

import { kapsoBaseUrl } from "../whatsapp.mjs";

const GRAPH_VERSION = "v24.0";
const TIMEOUT_MS = 15_000;
const PAGE_LIMIT = 100;
const TEMPLATE_FIELDS = "id,name,language,status,category,rejected_reason,quality_score";

export class KapsoTemplateError extends Error {
  constructor(message, { status = null, detail = null } = {}) {
    super(message);
    this.name = "KapsoTemplateError";
    this.status = status;
    this.detail = detail;
  }
}

function credentials() {
  const apiKey = process.env.KAPSO_API_KEY;
  const phoneNumberId = process.env.KAPSO_PHONE_NUMBER_ID;
  if (!apiKey || !phoneNumberId) throw new KapsoTemplateError("KAPSO_API_KEY and KAPSO_PHONE_NUMBER_ID must be set in server/.env");
  return { apiKey, phoneNumberId, base: kapsoBaseUrl() };
}

async function request(path, { method = "GET", body } = {}) {
  const { apiKey, base } = credentials();
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "X-API-Key": apiKey, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = json?.error?.error_user_msg || json?.error?.message || json?.error || `HTTP ${res.status}`;
    throw new KapsoTemplateError(`Kapso ${method} ${path.split("?")[0]} failed: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`, { status: res.status, detail: json?.error ?? null });
  }
  return json;
}

/** The WhatsApp Business Account that owns our configured phone number. */
export async function findBusinessAccountId() {
  const { phoneNumberId } = credentials();
  const json = await request(`/platform/v1/whatsapp/phone_numbers?per_page=50`);
  const match = (json.data || []).find((n) => String(n.phone_number_id) === String(phoneNumberId));
  if (!match?.business_account_id) throw new KapsoTemplateError("Configured phone number not found in this Kapso project");
  return String(match.business_account_id);
}

/** Every template on the account, all pages, as {id,name,language,status,category,rejected_reason}. */
export async function listTemplates(wabaId) {
  const out = [];
  let after = null;
  do {
    const qs = new URLSearchParams({ limit: String(PAGE_LIMIT), fields: TEMPLATE_FIELDS, ...(after ? { after } : {}) });
    const json = await request(`/meta/whatsapp/${GRAPH_VERSION}/${wabaId}/message_templates?${qs}`);
    out.push(...(json.data || []));
    after = json.paging?.next ? json.paging?.cursors?.after ?? null : null;
  } while (after);
  return out;
}

/** Submits one template version to Meta for review. */
export async function createTemplate(wabaId, payload) {
  return request(`/meta/whatsapp/${GRAPH_VERSION}/${wabaId}/message_templates`, { method: "POST", body: payload });
}
