// What happens around one assistant reply, decided in code:
//   before sending: escalation (rules an admin configured) and support tickets,
//                   so the reply can carry the ticket number;
//   after sending:  customer memory and the lead stage.
// The model's output is only an input here: a keyword or a configured category
// forces a person even when the model did not ask for one.
import { asksForDiscount, escalationKeyword } from "./whatsapp-agent-config.mjs";
import { openTicket } from "./support-tickets.mjs";
import { rememberFacts } from "./whatsapp-memory.mjs";
import { advanceStage, stageFromProfile } from "./whatsapp-leads.mjs";

const HANDOFF_LINE = {
  en: "A Zolo team member will reply here soon.",
  hi: "Zolo टीम का एक सदस्य जल्द ही यहाँ जवाब देगा।",
  hinglish: "Zolo team ka ek member jaldi yahan reply karega.",
};
const TICKET_LINE = {
  en: (n) => `Your reference number: ${n}`,
  hi: (n) => `आपका रेफ़रेंस नंबर: ${n}`,
  hinglish: (n) => `Aapka reference number: ${n}`,
};
const MENTIONS_TEAM = /\bteam\b|टीम|team member|colleague/i;
const NEGOTIATION_FROM = new Set(["QUOTATION_SHARED"]);

// Problems named in plain words decide the ticket category in code: the model
// filed "boxes arrived crushed" under ORDER_STATUS and "charged twice" under
// none. First match wins, so a double charge is never filed as a delivery issue.
const PROBLEM_WORDS = [
  ["PAYMENT_DISPUTE", /charged (me )?twice|double (charge|payment|deduct)|deducted twice|paid twice|money (was )?deducted|pa(i)?se (kat|cut)|do baar (paise|payment|charge)|दो बार (पैसे|पेमेंट|चार्ज)|पैसे कट/i],
  ["REFUND", /refund|रिफंड|pa(i)?se wapas|paisa wapas|पैसे वापस/i],
  ["BILLING", /invoice|\bbill\b|billing|\bgst\b.*(galat|wrong|extra|zyada)|(galat|wrong|extra|zyada).*\bgst\b|overcharg|extra charge|बिल|जीएसटी.*गलत|GST.*गलत/i],
  ["DAMAGED", /damag|broken|\bbroke\b|crush|\btorn\b|\bdent|leak|\bwet\b|soggy|squash|\btoot|\btut (gay|ke)|\bphat|फट|टूट|गील|क्षतिग्रस्त|डैमेज/i],
  ["WRONG_ITEM", new RegExp([
    /wrong (item|product|size|colou?r|box|boxes|order)|different (item|product)|not what i ordered|missing|galat (item|saman|samaan|product|size|maal|cheez)|गलत (सामान|आइटम|प्रोडक्ट|साइज|चीज़|चीज)|कम आए/.source,
    // "You sent silver, I ordered golden" / "12x14 manga tha, 10x12 aa gaya"
    /(sent|delivered|received|got|came)\b.*\bi ordered\b|\bi ordered\b.*\b(sent|delivered|received|got|came)\b|instead of/.source,
    /mang(a|aya|wa|waya)\s+tha.*\b(aa gaya|aaya|aya|bhej diya|bheja|mila)\b|मंगाया था.*(आया|आ गया|भेज|मिला)/.source,
  ].join("|"), "i")],
  ["PRODUCT_COMPLAINT", /quality|ghatiya|bekaa?r|घटिया|बेकार (क्वालिटी|माल)|doesn'?t (stick|work|seal|close)|not (sticking|working|sealing)|chipak(ta|ti)? (hi )?nahi|चिपक(ता|ती) (ही )?नहीं/i],
  ["DELIVERY", /\blate\b|\bdelay|not (yet )?(arrived|received|delivered)|(hasn'?t|has not|haven'?t|have not) (arrived|come|been delivered|received)|still waiting|supposed to (arrive|be delivered)|abhi tak nahi|nahi (aaya|aya|mila|pahuncha)|नहीं (आया|मिला|पहुंचा|पहुँचा)|अभी तक|देरी|लेट/i],
];
const PROBLEM_INTENTS = new Set(["complaint", "order_status", "payment"]);
// "I ordered the wrong size" is the customer's own pick: a return, not our error.
// "I ordered X but got Y" is our error, so only a pick the customer calls wrong counts.
const OWN_CHOICE = /\bi (ordered|picked|chose|selected) (the |a )?wrong\b|\b(maine|mene|humne)\b.*\bgalat\b.*\border\b|galat \w+( \w+)? (ka |ki )?order kar (diya|di|liya)|मैंने .*गलत .*ऑर्डर/i;

/** The problem category the customer's own words name ("arrived crushed" → DAMAGED), or null. */
export function namedProblem(message) {
  const text = String(message ?? "");
  const named = PROBLEM_WORDS.find(([category, re]) => re.test(text) && !(category === "WRONG_ITEM" && OWN_CHOICE.test(text)));
  return named ? named[0] : null;
}

/** The ticket category: the customer's own words when they name a problem, else the model's. */
export function supportCategory(answer, message) {
  const fromModel = answer.supportCategory ?? null;
  if (!fromModel && !PROBLEM_INTENTS.has(answer.intent)) return null;
  return namedProblem(message) ?? fromModel;
}

/**
 * The rules alone, without side effects: whether this turn goes to a person,
 * why (when the model did not ask for it), and which ticket category applies.
 */
export function escalationDecision(answer, message, escalation) {
  const category = supportCategory(answer, message);
  const keyword = escalationKeyword(message, escalation);
  const discount = escalation.discountRequests && asksForDiscount(message);
  const rule = keyword ? `keyword:${keyword}` : discount ? "discount_request" : category && escalation.categories.includes(category) ? `category:${category}` : null;
  const handoff = Boolean(answer.handoff || rule);
  // A plain "where is my order" the assistant answered needs no ticket.
  const ticketCategory = category && (category !== "ORDER_STATUS" || handoff) ? category : keyword ? "OTHER" : null;
  return { handoff, forced: rule && !answer.handoff ? rule : null, ticketCategory, highPriority: Boolean(keyword) };
}

/**
 * Decide hand-off and ticket for this turn. Opens (or reuses) the ticket.
 * @returns {{ handoff: boolean, forced: string|null, ticket: object|null }}
 */
export async function escalate(conversation, answer, message, config) {
  const d = escalationDecision(answer, message, config.escalation);
  const ticket = d.ticketCategory
    ? (await openTicket(conversation, { category: d.ticketCategory, summary: message, priority: d.highPriority ? "high" : null })).ticket
    : null;
  return { handoff: d.handoff, forced: d.forced, ticket };
}

/** The text actually sent: the model's reply plus the lines the backend owes the customer. */
export function finalReply(answer, { handoff, forced, ticket }) {
  const lang = HANDOFF_LINE[answer.language] ? answer.language : "en";
  const lines = [answer.reply];
  if (ticket) lines.push(TICKET_LINE[lang](ticket.ticketNumber));
  // A rule sent the chat to a person, or the model did without saying so: the
  // customer is always told that someone is coming.
  if (handoff && (forced || !MENTIONS_TEAM.test(answer.reply))) lines.push(HANDOFF_LINE[lang]);
  return lines.join("\n\n");
}

/**
 * After the reply is sent: remember what the customer stated and move the
 * lead forward. `customerText` is every customer message the facts may come from.
 */
export async function recordTurn(conversation, answer, { customerText, productsShown, message }) {
  const { profile } = await rememberFacts(conversation, answer.facts, customerText);
  let stage = conversation.leadStage;
  const step = async (to, reason) => { stage = await advanceStage({ ...conversation, leadStage: stage }, to, reason); };
  await step(stageFromProfile(profile), "requirement");
  if (productsShown) await step("PRODUCTS_RECOMMENDED", "products_sent");
  if (NEGOTIATION_FROM.has(stage) && (answer.intent === "objection" || asksForDiscount(message))) await step("NEGOTIATION", "objection_after_quote");
  return { profile, stage };
}
