// Builds the two Meta payloads from one registry definition, so creation and
// sending can never drift apart:
//   createPayload()  -> POST /{waba_id}/message_templates
//   sendPayload()    -> POST /{phone_number_id}/messages  (type: template)
// Parameter format is NAMED for header/body; URL buttons use positional {{1}}
// because Meta only allows positional variables in button URLs.

import { variablesIn } from "./validate.mjs";

const namedExamples = (text, params) =>
  variablesIn(text).map((name) => ({ param_name: name, example: params[name]?.example ?? "" }));

function headerComponent(v, params) {
  if (!v.header) return null;
  const component = { type: "HEADER", format: "TEXT", text: v.header };
  const examples = namedExamples(v.header, params);
  return examples.length ? { ...component, example: { header_text_named_params: examples } } : component;
}

function bodyComponent(v, params) {
  const component = { type: "BODY", text: v.body };
  const examples = namedExamples(v.body, params);
  return examples.length ? { ...component, example: { body_text_named_params: examples } } : component;
}

function buttonDefinition(b) {
  if (b.type === "QUICK_REPLY") return { type: "QUICK_REPLY", text: b.text };
  if (b.type === "PHONE_NUMBER") return { type: "PHONE_NUMBER", text: b.text, phone_number: b.phone };
  const button = { type: "URL", text: b.text, url: b.url };
  return b.url.includes("{{1}}") ? { ...button, example: [b.example] } : button;
}

/** Meta "create message template" body for one language version. */
export function createPayload(template, language) {
  const v = template.languages[language];
  const components = [
    headerComponent(v, template.params),
    bodyComponent(v, template.params),
    v.footer ? { type: "FOOTER", text: v.footer } : null,
    v.buttons?.length ? { type: "BUTTONS", buttons: v.buttons.map(buttonDefinition) } : null,
  ].filter(Boolean);
  return { name: template.name, language, category: template.category, parameter_format: "NAMED", components };
}

function textParams(text, values) {
  return variablesIn(text).map((name) => ({ type: "text", parameter_name: name, text: String(values[name]) }));
}

/**
 * Meta send body for a template message. `values` must already be resolved
 * from verified records; a missing value throws rather than sending a blank.
 */
export function sendPayload(template, language, to, values) {
  const v = template.languages[language];
  const needed = new Set([...variablesIn(v.header), ...variablesIn(v.body)]);
  for (const b of v.buttons || []) if (b.urlParam) needed.add(b.urlParam);
  const missing = [...needed].filter((n) => values[n] === undefined || values[n] === null || String(values[n]).trim() === "");
  if (missing.length) throw new Error(`template ${template.name}: missing values for ${missing.join(", ")}`);

  const components = [];
  const headerParams = textParams(v.header || "", values);
  if (headerParams.length) components.push({ type: "header", parameters: headerParams });
  const bodyParams = textParams(v.body, values);
  if (bodyParams.length) components.push({ type: "body", parameters: bodyParams });
  (v.buttons || []).forEach((b, index) => {
    if (b.type === "URL" && b.urlParam) {
      components.push({ type: "button", sub_type: "url", index: String(index), parameters: [{ type: "text", text: String(values[b.urlParam]) }] });
    }
  });
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: { name: template.name, language: { code: language }, components },
  };
}

/** Plain-text rendering of a version with its sample values, for previews. */
export function renderPreview(template, language, values = null) {
  const v = template.languages[language];
  const fill = (text = "") => text.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, (_, n) => String((values ?? {})[n] ?? template.params[n]?.example ?? `{{${n}}}`));
  return {
    header: v.header ? fill(v.header) : null,
    body: fill(v.body),
    footer: v.footer ?? null,
    buttons: (v.buttons || []).map((b) => (b.type === "URL" && b.urlParam ? `${b.text} → ${b.url.replace("{{1}}", String((values ?? {})[b.urlParam] ?? template.params[b.urlParam]?.example))}` : b.type === "URL" ? `${b.text} → ${b.url}` : b.text)),
  };
}
