// Language helpers for the WhatsApp assistant (shared by the agent and the
// retrieval layer).
// Hindi words written in English letters that are not also common English
// words, so one hit is a reliable Hinglish signal.
export const HINGLISH_WORDS = new Set(("hai hain kya kyaa chahiye chaiye chahie mujhe muje hume humein hamein bhai bhaiya aap aapka aapki aapke apna apni kitna kitne kitni " +
  "nahi nahin nhi mera mere meri paas milega milegi milenge wala wali wale karna karo kariye karein krna hoga hogi kab kaise kaisa kyu kyun haan haa ji " +
  "bata batao bataiye bataye dijiye chahte sakte sakta raha rahe rahi thoda abhi yeh woh kuch aur mein hum tum kaun konsa kaunsa jaldi accha acha theek thik " +
  "dena lena bhejo bhejiye chahiyee kijiye karwana banwana rupaye paise ke ki ka ko liye saath sath bhi toh wala chahiyein " +
  // Time and delivery talk ("kal tak aa jayega?"). Not "do", "ho", "to": they are English words too.
  "kal aaj parso tak jayega jayegi jaega jaegi ayega aayega aayegi aayenge hojayega hojayegi dedo dijiye karenge karoge milta milti chaiye " +
  // Asking for a person or for help ("kisi insaan se baat karao").
  "kisi kisise baat karao karwao karwaiye insaan banda bando madad samjhao samjhaiye").split(" "));

// Units and counts carry no language: "100ml, 2000 pcs" is answered in the
// language the customer was already writing in.
const LANGUAGE_NEUTRAL = /(?:\b|(?<=\d))(ml|ltr|litres?|liters?|kg|kgs|gm|gms|g|cm|mm|inch|inches|in|ft|pcs|pc|pieces?|nos|units?|gsm|ply|x)\b/gi;

/** The reply language: this message's, or the customer's last message's when this one is only numbers and units. */
export function replyLanguage(message, history = []) {
  const own = detectLanguage(message);
  if (own !== "en" || /[a-z]{2,}/i.test(String(message ?? "").replace(LANGUAGE_NEUTRAL, ""))) return own;
  const earlier = [...history].reverse().find((m) => m.direction === "INBOUND" && m.body && m.type !== "image");
  return earlier ? detectLanguage(earlier.body) : own;
}

/** "hi" for Devanagari, "hinglish" for Roman-script Hindi, otherwise "en". */
export function detectLanguage(text) {
  const t = String(text ?? "");
  const devanagari = (t.match(/[\u0900-\u097F]/g) ?? []).length;
  const latin = (t.match(/[a-z]/gi) ?? []).length;
  if (devanagari > 0 && devanagari >= latin * 0.5) return "hi";
  const words = t.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((w) => HINGLISH_WORDS.has(w)) ? "hinglish" : "en";
}

// Words that carry no product meaning in a search ("need", "rate", "please").
const SEARCH_STOPWORDS = new Set(("need needs want wants have having please price prices rate rates cost costs quote quotation what which does your from with " +
  "about available availability some send share tell give show also want looking enquiry inquiry order hello thanks thank sir madam team").split(" "));

/**
 * The product words of a message: Hinglish filler and generic words removed,
 * Devanagari kept as is (the embedding model is multilingual). Returns the
 * original text when nothing would be left.
 */
export function searchText(text) {
  const kept = withoutFiller(text);
  const base = kept || String(text ?? "");
  const extra = packagingTerms(text).filter((t) => !base.toLowerCase().includes(t));
  return extra.length ? `${base} ${extra.join(" ")}` : base;
}

// Hindi and Hinglish packaging words, and the goods customers describe instead
// of a product ("kapde bhejne hain"), mapped to the English words the catalogue
// uses. The multilingual embedding scores "कांच की बरनी" below unrelated
// English rows, so search gets the English terms too. Only steers retrieval:
// every product shown still comes from the live catalogue.
const PACKAGING_TERMS = [
  [/कांच|काँच|\bkaa?nch\b/i, "glass"],
  [/बरनी|बर्नी|जार|\bbarni\b/i, "jar"],
  [/डिब्ब|डब्ब|\bdi?bb[ae]\b|\bdabb[ae]\b/i, "box"],
  [/गत्त|\bgatt[ae]\b/i, "cardboard corrugated"],
  [/टेप/, "tape"],
  [/फ्रेजाइल|फ्रैजाइल|नाज़ुक|नाजुक|\bnazuk\b/i, "fragile"],
  [/थैल|\bthai?l[aie]\b/i, "bag pouch"],
  [/पाउच/, "pouch"],
  [/लिफाफ|लिफ़ाफ़|\blifaa?fa\b/i, "mailer envelope"],
  [/बोतल|\bbotal\b/i, "bottle"],
  [/ढक्कन|\bdhakk?an\b/i, "lid"],
  [/कागज|काग़ज़|\bkaa?ga[zj]\b/i, "paper kraft"],
  [/ट्यूब/, "tube"],
  [/स्टिकर/, "sticker"],
  [/अचार|\bacha+r\b|\bpickles?\b/i, "glass jar food container"],
  [/कपड़|कपड|साड़ी|\bkapd[aeo]\b|\bclothe?s?\b|\bclothing\b|\bt-?shirts?\b|\bgarments?\b|\bapparel\b|\bsarees?\b|\bkurt[ia]s?\b/i, "poly mailer bag clothing"],
  [/मिठाई|\bmithai\b|\bsweets\b/i, "sweet box"],
  [/केक|\bcakes?\b|\bpastr(y|ies)\b|\bbakery\b|\bcookies\b/i, "bakery box"],
  [/साबुन|\bsaa?bun\b|\bsoaps?\b/i, "cosmetic box"],
  [/बिरयानी|खाना|टिफिन|\bbiryani\b|\bnoodles?\b|\bkhana\b|\btiffin\b|\bcloud kitchen\b|\btakeaway\b|\brestaurant\b/i, "food packaging takeout box bowl"],
  [/चाय|\bchai\b|\bchaa?y\b/i, "tea pouch"],
  [/मसाल|\bmasala\b|\bspices?\b/i, "food pouch"],
  [/इत्र|\battar\b|\bperfumes?\b/i, "perfume box"],
  [/गहन|\bgehn[ae]\b|\bjewell?e?ry\b/i, "jewelry gift box"],
  [/तोहफ|गिफ्ट|\btohfa\b/i, "gift box"],
  [/दवा|\bdawa(i|ai)?\b|\bmedicines?\b|\btablets?\b/i, "pill bottle blister"],
];

/** English catalogue words for the Hindi/Hinglish packaging words in a message. */
export function packagingTerms(text) {
  const t = String(text ?? "");
  return [...new Set(PACKAGING_TERMS.filter(([re]) => re.test(t)).map(([, terms]) => terms))];
}

function withoutFiller(text) {
  return String(text ?? "")
    .split(/\s+/)
    .filter((w) => {
      const word = w.toLowerCase().replace(/[^a-z]/g, "");
      if (!word) return /[\u0900-\u097F\d]/.test(w);
      return !HINGLISH_WORDS.has(word) && !SEARCH_STOPWORDS.has(word);
    })
    .join(" ")
    .replace(/[?!.,]+/g, " ")
    .trim();
}
