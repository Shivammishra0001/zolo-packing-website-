// Validates a template definition from the registry against Meta's template
// rules before anything is sent to Kapso/Meta. Errors block submission;
// warnings are shown in the preview report for a human to judge.
//
// Limits, verified 18 Dec 2026 against Meta's template-components and
// template-review pages, Kapso's templates reference and vendor docs:
//   header text 60, body 1024, footer 60, at most one header variable,
//   no footer variables, at most 10 buttons, 2 URL buttons, 1 phone button,
//   QUICK_REPLY never interleaved with URL/PHONE buttons, a URL variable only
//   at the end of the URL, no variable at the start or end of the body/header
//   ("dangling parameters"), no two variables side by side.
// Button labels: sources disagree (20 vs 25 characters), so the stricter 20
// is enforced. Meta publishes no exact variable-to-text ratio; that check is a
// warning only.

export const LIMITS = Object.freeze({
  name: 512,
  header: 60,
  body: 1024,
  footer: 60,
  buttonText: 20,
  buttons: 10,
  urlButtons: 2,
  phoneButtons: 1,
  url: 2000,
});

export const CATEGORIES = Object.freeze(["UTILITY", "MARKETING"]);
export const LANGUAGES = Object.freeze(["en", "hi"]);
export const SITE_ORIGIN = "https://zolopacking.com";

const NAME_RE = /^zolo_[a-z0-9_]+$/;
const PARAM_NAME_RE = /^[a-z][a-z0-9_]*$/;
const VAR_RE = /\{\{\s*([^}]*?)\s*\}\}/g;
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const FORMAT_CHARS_RE = /[*_~`]/;
// Fewer than this many fixed words per variable reads as "too many variables
// for the message length" — Meta's wording; it gives no number.
const MIN_WORDS_PER_VARIABLE = 3;

export function variablesIn(text = "") {
  return [...text.matchAll(VAR_RE)].map((m) => m[1]);
}

function checkVariables(where, text, errors) {
  const vars = variablesIn(text);
  for (const v of vars) {
    if (!PARAM_NAME_RE.test(v)) errors.push(`${where}: variable "{{${v}}}" must be lowercase letters, digits and underscores`);
  }
  const trimmed = text.trim();
  if (/^\{\{/.test(trimmed)) errors.push(`${where}: must not start with a variable`);
  if (/\}\}[.!?]?$/.test(trimmed)) errors.push(`${where}: must not end with a variable (add fixed text after it)`);
  if (/\}\}\s*\{\{/.test(text)) errors.push(`${where}: two variables must not sit side by side`);
  if ((text.match(/\{\{/g) || []).length !== (text.match(/\}\}/g) || []).length) errors.push(`${where}: unbalanced braces`);
  return vars;
}

function checkHeader(header, errors) {
  if (!header) return [];
  if (header.length > LIMITS.header) errors.push(`header: ${header.length} characters, limit ${LIMITS.header}`);
  if (/\n/.test(header)) errors.push("header: must be a single line");
  if (EMOJI_RE.test(header)) errors.push("header: emoji are not allowed");
  if (FORMAT_CHARS_RE.test(header.replace(VAR_RE, ""))) errors.push("header: formatting characters (* _ ~ `) are not allowed");
  const vars = checkVariables("header", header, errors);
  if (vars.length > 1) errors.push("header: at most one variable");
  return vars;
}

function checkBody(body, errors, warnings) {
  if (!body || !body.trim()) {
    errors.push("body: required");
    return [];
  }
  if (body.length > LIMITS.body) errors.push(`body: ${body.length} characters, limit ${LIMITS.body}`);
  const vars = checkVariables("body", body, errors);
  const fixedWords = body.replace(VAR_RE, " ").split(/\s+/).filter(Boolean).length;
  if (vars.length && fixedWords / vars.length < MIN_WORDS_PER_VARIABLE) {
    warnings.push(`body: ${vars.length} variables for ${fixedWords} fixed words — Meta may reject it as too many variables for its length`);
  }
  return vars;
}

function checkFooter(footer, errors) {
  if (!footer) return;
  if (footer.length > LIMITS.footer) errors.push(`footer: ${footer.length} characters, limit ${LIMITS.footer}`);
  if (variablesIn(footer).length) errors.push("footer: variables are not allowed");
}

function checkUrlButton(b, i, errors) {
  if (!b.url) {
    errors.push(`button ${i + 1}: URL is required`);
    return;
  }
  if (b.url.length > LIMITS.url) errors.push(`button ${i + 1}: URL longer than ${LIMITS.url}`);
  if (!b.url.startsWith(`${SITE_ORIGIN}/`)) errors.push(`button ${i + 1}: URL must be on ${SITE_ORIGIN} (no invented links)`);
  const vars = b.url.match(/\{\{[^}]*\}\}/g) || [];
  if (vars.length > 1 || (vars.length === 1 && (vars[0] !== "{{1}}" || !b.url.endsWith("{{1}}")))) {
    errors.push(`button ${i + 1}: a URL may hold one variable, {{1}}, at the very end`);
  }
  if (vars.length && !b.urlParam) errors.push(`button ${i + 1}: urlParam (the registry parameter that fills {{1}}) is required`);
  if (vars.length && !b.example) errors.push(`button ${i + 1}: example URL is required`);
}

function checkButtons(buttons = [], errors) {
  if (buttons.length > LIMITS.buttons) errors.push(`buttons: ${buttons.length}, limit ${LIMITS.buttons}`);
  const kinds = buttons.map((b) => (b.type === "QUICK_REPLY" ? "QR" : "CTA"));
  const firstCta = kinds.indexOf("CTA");
  if (firstCta !== -1 && kinds.slice(firstCta).includes("QR") && kinds.slice(0, firstCta).includes("QR")) {
    errors.push("buttons: quick replies must not be interleaved with URL/phone buttons");
  }
  if (buttons.filter((b) => b.type === "URL").length > LIMITS.urlButtons) errors.push(`buttons: at most ${LIMITS.urlButtons} URL buttons`);
  if (buttons.filter((b) => b.type === "PHONE_NUMBER").length > LIMITS.phoneButtons) errors.push(`buttons: at most ${LIMITS.phoneButtons} phone button`);
  buttons.forEach((b, i) => {
    if (!["QUICK_REPLY", "URL", "PHONE_NUMBER"].includes(b.type)) errors.push(`button ${i + 1}: unsupported type ${b.type}`);
    if (!b.text || b.text.length > LIMITS.buttonText) errors.push(`button ${i + 1}: text must be 1-${LIMITS.buttonText} characters`);
    if (b.type === "URL") checkUrlButton(b, i, errors);
    if (b.type === "PHONE_NUMBER" && !/^\+\d{8,15}$/.test(b.phone || "")) errors.push(`button ${i + 1}: phone must be +<country><number>`);
  });
}

/** Validates one language version against the template's declared params. */
export function validateVersion(template, language) {
  const errors = [];
  const warnings = [];
  const v = template.languages?.[language];
  if (!v) return { errors: [`missing ${language} version`], warnings };
  const used = [...checkHeader(v.header, errors), ...checkBody(v.body, errors, warnings)];
  checkFooter(v.footer, errors);
  checkButtons(v.buttons, errors);

  const declared = new Set(Object.keys(template.params || {}));
  for (const name of used) if (!declared.has(name)) errors.push(`variable {{${name}}} has no declared param`);
  for (const b of v.buttons || []) if (b.urlParam && !declared.has(b.urlParam)) errors.push(`button urlParam "${b.urlParam}" has no declared param`);
  return { errors: errors.map((e) => `[${language}] ${e}`), warnings: warnings.map((w) => `[${language}] ${w}`) };
}

/** Validates a whole registry entry, all of its languages included. */
export function validateTemplate(template) {
  const errors = [];
  const warnings = [];
  if (!NAME_RE.test(template.name || "") || template.name.length > LIMITS.name) {
    errors.push(`name "${template.name}" must be lowercase, zolo_-prefixed, letters/digits/underscores`);
  }
  if (!CATEGORIES.includes(template.category)) errors.push(`category must be one of ${CATEGORIES.join(", ")}`);
  for (const [name, p] of Object.entries(template.params || {})) {
    if (!PARAM_NAME_RE.test(name)) errors.push(`param "${name}" must be lowercase letters, digits and underscores`);
    if (!p.example) errors.push(`param "${name}" needs a sample value`);
    if (!p.source) errors.push(`param "${name}" needs a source (the verified record field it comes from)`);
  }
  const languages = Object.keys(template.languages || {});
  if (!languages.length) errors.push("at least one language version is required");
  for (const lang of languages) {
    if (!LANGUAGES.includes(lang)) {
      errors.push(`language "${lang}" is not supported here`);
      continue;
    }
    const r = validateVersion(template, lang);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
  }
  if (template.category === "MARKETING" && !template.requiresMarketingConsent) {
    errors.push("MARKETING templates must require marketing consent");
  }
  return { errors, warnings };
}

/** Validates the registry as a whole: per-template rules plus uniqueness. */
export function validateRegistry(templates) {
  const results = new Map();
  const names = new Map();
  const bodies = new Map();
  for (const t of templates) {
    const r = validateTemplate(t);
    if (names.has(t.name)) r.errors.push(`duplicate template name (also ${names.get(t.name)})`);
    names.set(t.name, t.key);
    for (const [lang, v] of Object.entries(t.languages || {})) {
      const sig = `${lang}|${v.body}|${v.footer || ""}`;
      if (bodies.has(sig)) r.errors.push(`[${lang}] body+footer duplicates ${bodies.get(sig)} (Meta rejects duplicates)`);
      bodies.set(sig, t.name);
    }
    results.set(t.key, r);
  }
  return results;
}
