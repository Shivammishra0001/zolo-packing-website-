// Checks on every model-written WhatsApp reply, in code. A failed check gets
// one rewrite with the reason; a rewrite that fails again is replaced by a
// fixed safe reply. The reason is stored on the message as `guard`.
//   ungrounded_price      a rupee amount not in the context
//   ungrounded_percent    a percentage (discount, "20% off") not in the context
//   ungrounded_order      an order number not in the context
//   ungrounded_timeframe  a number of days/hours/weeks not in the context
//   ungrounded_link       a zolopacking.com link that is not a real page
//   ungrounded_claim      certifications, quality checks, offices, client counts
//   ungrounded_promise    a resend, replacement, refund or order the team has not decided
// Wrong language is a soft check: it earns a rewrite, never the safe reply.
import { detectLanguage } from "./whatsapp-language.mjs";

/** Rupee amounts a text states, as numbers ("₹12.50", "Rs 1,200", "500 rupaye"). */
export function quotedAmounts(text) {
  const out = [];
  const patterns = [
    /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)/gi,
    /([\d,]+(?:\.\d+)?)\s*(?:rs\b|rupees?|rupaye|rupay|रुपये|रुपए|रु\.?)/gi,
  ];
  for (const re of patterns) for (const m of String(text ?? "").matchAll(re)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

const TIME_UNIT = "(?:business\\s+|working\\s+)?(?:days?|din|दिन|weeks?|hafte|hafta|हफ्ते|सप्ताह|hours?|hrs?|ghante|घंटे|months?|mahine|महीने)";
const TIMEFRAME = new RegExp(`(\\d+(?:\\s*(?:-|–|to|se|से)\\s*\\d+)?)\\s*${TIME_UNIT}`, "gi");

/** Number-of-days/weeks/hours claims ("3-5 business days", "2 din"). */
export function quotedTimeframes(text) {
  return [...String(text).matchAll(TIMEFRAME)].map((m) => m[1].match(/\d+/g)).flat();
}

/** Percentages a text states ("20% off", "10 percent", "15 प्रतिशत"). */
export function quotedPercents(text) {
  return [...String(text ?? "").matchAll(/(\d+(?:\.\d+)?)\s*(?:%|percent\b|per cent\b|प्रतिशत)/gi)].map((m) => Number(m[1]));
}

// Our own links. Anything after the domain counts: an invented path lands the
// customer on a blank page. Real public pages are listed here; product and
// category links are allowed only when CONTEXT gives them.
const SITE_LINK = /zolopacking\.com(\/[^\s)\]>"'*,]*)?/gi;
export const siteLinks = (text) => [...String(text ?? "").matchAll(SITE_LINK)].map((m) => m[0].toLowerCase().replace(/[.:;!?]+$/, ""));
const SITE_PAGES = ["", "/", "/products", "/categories", "/rfq", "/order-tracking", "/account/orders", "/contact", "/cart",
  "/marketplace", "/marketplace/apply", "/marketplace/partner", "/zolo-rewards", "/sustainability", "/adsens", "/adsens#services",
  "/seller/login", "/seller/login?tab=register"].map((p) => `zolopacking.com${p}`);

// Claims a sales assistant reaches for when it has no facts. Allowed only when
// CONTEXT itself says them (an admin knowledge entry, for instance).
const CLAIMS = [
  /certif/i, /\biso\b/i, /quality (check|control|assurance|test)/i, /industry[- ]standard/i, /\btested\b/i,
  /(sourced|made) (from|by) (reliable|trusted|certified|top)/i, /trusted by/i, /\d+\+?\s*(happy )?(clients|customers|businesses|brands)\b/i,
  /\d+\+?\s*years? (of )?(experience|in business)/i, /\b(our|हमारा|hamara|humara) (office|shop|warehouse|factory)\b/i,
  /(office|shop|warehouse|godown|factory) (hai|है)/i, /ऑफिस|दुकान|गोदाम/,
];
const claimsIn = (text) => CLAIMS.filter((re) => re.test(text)).map(String);

// Outcomes only staff decide after review. The assistant may say the team will
// look into it, never that it will happen.
const PROMISES = [
  /\bwe('ll| will| can| shall)( (now|immediately|quickly))? (resend|re-send|replace|refund|reship|re-ship|exchange)\b/i,
  /\b(we('ll| will| can)|i('ll| will)) (send|ship|dispatch) (you )?(a |the )?(new|replacement|correct|fresh)\b/i,
  /\barrange (the |a )?(correct |new )?(shipment|replacement|refund|re-?delivery|exchange)\b/i,
  /\b(refund|replacement|exchange) (is|has been|will be) (approved|processed|initiated|arranged|confirmed)\b/i,
  /\b(order|it) (is|has been) (placed|confirmed|booked)\b/i,
  /(refund|replace|exchange|wapas|dobara bhej|bhej) (kar |de )?(denge|dege|dete hain|diya jayega|ho jayega)/i,
  /(रिफंड|बदल|दोबारा भेज|वापस) (कर |दे )?(देंगे|दिया जाएगा|हो जाएगा)/,
  /whatsapp (se|pe|par|par hi|pe hi) (bhi )?order (kar sakte|le lenge|ho jayega)|(take|place|book) (your |the )?order (here|on whatsapp)/i,
];
const promisesIn = (text) => PROMISES.filter((re) => re.test(text)).map(String);

/**
 * Hard checks. `groundText` is everything the reply may repeat: the context,
 * the customer's message, and admin-published policy and instructions.
 */
export function checkReply(reply, { allowedAmounts, groundText }) {
  const ungroundedPrice = quotedAmounts(reply).some((n) => !allowedAmounts.some((a) => Math.abs(a - n) < 0.01));
  if (ungroundedPrice) return "ungrounded_price";
  const percents = new Set(quotedPercents(groundText));
  if (quotedPercents(reply).some((n) => !percents.has(n))) return "ungrounded_percent";
  const orderRefs = reply.match(/\bORD-[A-Z0-9-]+/gi) ?? [];
  if (orderRefs.some((o) => !groundText.toUpperCase().includes(o.toUpperCase()))) return "ungrounded_order";
  const groundedNumbers = new Set(quotedTimeframes(groundText));
  if (quotedTimeframes(reply).some((n) => !groundedNumbers.has(n))) return "ungrounded_timeframe";
  const knownLinks = new Set([...siteLinks(groundText), ...SITE_PAGES]);
  if (siteLinks(reply).some((l) => !knownLinks.has(l))) return "ungrounded_link";
  const groundedClaims = new Set(claimsIn(groundText));
  if (claimsIn(reply).some((c) => !groundedClaims.has(c))) return "ungrounded_claim";
  // A policy an admin published ("we replace damaged items") may be repeated.
  const groundedPromises = new Set(promisesIn(groundText));
  if (promisesIn(reply).some((p) => !groundedPromises.has(p))) return "ungrounded_promise";
  return null;
}

/** "language" when a Hindi or Hinglish customer got an English reply. */
export function languageIssue(reply, language) {
  if (language === "hi") {
    const devanagari = (reply.match(/[\u0900-\u097F]/g) ?? []).length;
    const latin = (reply.match(/[a-z]/gi) ?? []).length;
    return devanagari < latin * 0.5 ? "language" : null;
  }
  if (language === "hinglish") return detectLanguage(reply) === "en" ? "language" : null;
  return null;
}

// Stored as a message's guard when the first draft failed a check and the
// rewrite passed: the customer got a model reply, not the safe one.
export const REWRITTEN_PREFIX = "rewritten:";

/** What the model is told when its first draft failed a check. */
export const REVISE_NOTE = {
  ungrounded_price: "Your reply stated a rupee amount that is not in CONTEXT. Write the reply again with no amount at all: name the fitting products and say our team will share the price in a quotation.",
  ungrounded_percent: "Your reply stated a percentage (a discount or offer) that is not in CONTEXT or SALES POLICY. Write it again with no percentage and no discount; our sales team decides special pricing.",
  ungrounded_order: "Your reply named an order number that is not in CONTEXT or the conversation. Write it again without any order number.",
  ungrounded_timeframe: "Your reply promised a time or number of days that is not in CONTEXT. Write it again without any time, day count or date; say our team will confirm.",
  ungrounded_link: "Your reply contained a zolopacking.com link that is not in CONTEXT or your instructions. Write it again using only links given there, exactly as written.",
  ungrounded_claim: "Your reply claimed something CONTEXT does not state (certification, quality checks, sourcing, an office or shop, client numbers or experience). Write it again without that claim: use only listed product specs, and offer that our team can answer quality questions.",
  ungrounded_promise: "Your reply promised a resend, replacement, refund, exchange or a placed order. Only our team decides that after reviewing it. Write it again without promising any outcome: apologise, ask for what is missing, and say our team will review it.",
  language: "Your reply is in the wrong language. Write the same reply again entirely in the REPLY LANGUAGE given above; keep product names and links exactly as written.",
};

export const SAFE_REPLY = {
  en: "Thank you! Our team will confirm the exact details and get back to you shortly.",
  hi: "धन्यवाद! हमारी टीम सही जानकारी कन्फर्म करके जल्द ही आपको जवाब देगी।",
  hinglish: "Dhanyavaad! Hamari team exact details confirm karke aapko jaldi reply karegi.",
};

/** WhatsApp bolds with one asterisk; "**name**" from the model would show the stars. */
export const whatsappText = (text) => String(text ?? "").trim().replace(/\*\*([^*\n]+)\*\*/g, "*$1*");
