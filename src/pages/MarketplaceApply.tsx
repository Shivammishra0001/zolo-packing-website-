import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, ShieldCheck, Upload, X } from "lucide-react";
import { Button, Field, Input, Select, Textarea, Breadcrumb, ErrorState } from "../components/UI";
import { useAuthSession } from "../components/auth/AuthContext";
import { useAuthGuard } from "../components/auth/AuthGuard";
import { INDIAN_STATES } from "@/lib/auth/constants";
import { ApiError } from "@/lib/api/client";
import {
  applicationsApi, STATUS_FLOW, STATUS_LABEL,
  type Application, type ApplicationInput, type Journey, type Program, type ProgramOption,
} from "@/lib/api/marketplace";

/* =========================================================
   ZOLO MARKETPLACE — two-step application ("Join Marketplace") + tracking.
   Route: /marketplace/apply?journey=IDEA|BUSINESS|SUPPORT&support=a,b&women=1&lang=hi
   (/startup-hand/apply and /helping-hand/apply redirect here.)

   * Guests fill the form; the existing auth modal opens on submit and the
     submission resumes after sign-in or registration (useAuthGuard).
   * Identity is the session. The server owns the number, the status and
     every transition; this page only shows them.
   * Nothing sensitive is asked: no Aadhaar, PAN, bank or documents.
   * Hindi or English labels (toggle, remembered on this device); the
     choice also becomes the preferred language for guidance.
   ========================================================= */

type Lang = "hi" | "en";
const LANG_KEY = "zolo.marketplace.lang";

const T = {
  en: {
    crumbs: ["Marketplace", "Join"], eyebrow: "Zolo Marketplace",
    title1: "Tell us about yourself", title2: "Tell us about your business", intro: "Two short steps. A Zolo coordinator reads every application.",
    stepOf: (n: number) => `Step ${n} of 2`, lang: "Form language",
    fullName: "Full name", mobile: "Mobile number", mobileHint: "We will call or WhatsApp you on this number.", email: "Email", optional: "Optional",
    city: "City or village", state: "State", chooseState: "Choose your state", pincode: "PIN code", pinHint: "6 digits", preferred: "Language for guidance", hindi: "Hindi", english: "English",
    journey: "Where are you today?", businessName: "Business name", category: "What do you make or sell?", chooseCategory: "Choose one",
    description: "Tell us a little about it", descriptionHint: "For example: “I make cotton bags at home and sell them at the weekly market.”",
    services: "Which services do you need?", servicesHint: "Choose all that apply.",
    resources: "What would help you begin?", resourcesHint: "Helping Hand requests. A Zolo coordinator checks every request first.", resourceDetails: "Anything specific?", resourceDetailsHint: "For example: “A second-hand sewing machine.”",
    challenge: "What is your biggest challenge right now?", chooseChallenge: "Choose one",
    budget: "How much could you spend to start or grow?", budgetHint: "Optional · an estimate is fine", chooseBudget: "Prefer not to say",
    photos: "Photos of your products", photosHint: "Optional · up to 4 · JPG, PNG or WebP · 10 MB each", addPhotos: "Add photos", remove: "Remove",
    consent: "I agree that Zolo may contact me about this application and use these details to prepare my support plan. Nothing here is shared outside Zolo without my consent.",
    optionalHead: "Optional",
    womenLed: "My business is led by a woman", womenLedHint: "For the Women Entrepreneur Program and the “women-led” filter. Everyone is assessed on the same eligibility.",
    listing: "List my business on the Zolo Marketplace once Zolo has verified it", listingHint: "Shows your business name, category, town and product photos — never your name, phone or address. You can switch this off at any time.",
    listingTrackTitle: "Marketplace listing", listingOn: "You agreed to be listed. Zolo will publish your store after verifying your business.", listingOff: "You have not agreed to be listed. Your application is not affected.",
    listingLive: "Your store is live.", listingHidden: "Your store is hidden.", viewStore: "View your store", allowListing: "Allow listing", stopListing: "Stop listing my business",
    next: "Continue", back: "Back", submit: "Submit application", submitting: "Submitting…", signInNote: "When you submit, you will be asked to sign in or create a free Zolo account, so you can follow your application.",
    fix: "Please check these answers:", required: "Please fill this in", badName: "Enter your full name", badMobile: "Enter a 10-digit mobile number, for example 98765 43210", badEmail: "Enter a valid email, for example name@example.com", badPin: "Enter your 6-digit PIN code", badCity: "Enter your city or village", pickState: "Choose your state",
    pickCategory: "Choose what you make or sell", shortDescription: "Write at least a few words about your idea or business", pickService: "Choose at least one service", pickChallenge: "Choose your biggest challenge", agree: "Please tick the box so we can contact you",
    doneTitle: "Your application is in.", doneBody: "Keep this number safe. A coordinator will call you on your mobile number.", yourNumber: "Application number",
    track: "Your application", progress: "Progress", submittedOn: "Submitted", withdraw: "Withdraw application", withdrawConfirm: "Withdraw this application? You can apply again later.",
    photosTitle: "Product photos", uploadFailed: (n: string) => `Could not upload ${n}`, openAlready: "You already have an application with us. Its progress is below.", applyAgain: "Start a new application", backToPage: "Back to Marketplace",
    tooMany: "You can add up to 4 photos", tooBig: (n: string) => `${n} is larger than 10 MB`, badType: (n: string) => `${n} is not a JPG, PNG or WebP image`,
    programError: "We could not load the form options.", now: "Now",
    notAsked: "What we do not ask for", notAskedBody: "No Aadhaar, PAN, bank details or documents. If a later step ever needs one, your coordinator tells you exactly why first.",
    next3: "What happens next", next3Items: ["You get an application number straight away.", "A coordinator calls you, usually in Hindi or English, as you choose.", "Together you agree what your business needs first."],
  },
  hi: {
    crumbs: ["मार्केटप्लेस", "जुड़ें"], eyebrow: "Zolo Marketplace",
    title1: "अपने बारे में बताइए", title2: "अपने व्यवसाय के बारे में बताइए", intro: "दो छोटे चरण। हर आवेदन Zolo का एक समन्वयक पढ़ता है।",
    stepOf: (n: number) => `चरण ${n} / 2`, lang: "फ़ॉर्म की भाषा",
    fullName: "पूरा नाम", mobile: "मोबाइल नंबर", mobileHint: "हम इसी नंबर पर कॉल या WhatsApp करेंगे।", email: "ईमेल", optional: "वैकल्पिक",
    city: "शहर या गाँव", state: "राज्य", chooseState: "अपना राज्य चुनें", pincode: "पिन कोड", pinHint: "6 अंक", preferred: "मार्गदर्शन की भाषा", hindi: "हिंदी", english: "अंग्रेज़ी",
    journey: "आज आप कहाँ हैं?", businessName: "व्यवसाय का नाम", category: "आप क्या बनाते या बेचते हैं?", chooseCategory: "एक चुनें",
    description: "इसके बारे में थोड़ा बताइए", descriptionHint: "जैसे: “मैं घर पर कपड़े के थैले बनाती हूँ और साप्ताहिक बाज़ार में बेचती हूँ।”",
    services: "आपको कौन-सी सेवाएँ चाहिए?", servicesHint: "जो भी लागू हो, सब चुनें।",
    resources: "शुरू करने के लिए क्या मदद चाहिए?", resourcesHint: "हेल्पिंग हैंड अनुरोध। हर अनुरोध पहले Zolo का समन्वयक जाँचता है।", resourceDetails: "कुछ ख़ास?", resourceDetailsHint: "जैसे: “एक पुरानी सिलाई मशीन।”",
    challenge: "अभी आपकी सबसे बड़ी चुनौती क्या है?", chooseChallenge: "एक चुनें",
    budget: "शुरू करने या बढ़ाने में आप कितना ख़र्च कर सकते हैं?", budgetHint: "वैकल्पिक · अंदाज़ा काफ़ी है", chooseBudget: "नहीं बताना चाहते",
    photos: "उत्पादों की तस्वीरें", photosHint: "वैकल्पिक · अधिकतम 4 · JPG, PNG या WebP · 10 MB तक", addPhotos: "तस्वीरें जोड़ें", remove: "हटाएँ",
    consent: "मैं सहमत हूँ कि Zolo इस आवेदन के बारे में मुझसे संपर्क कर सकता है और मेरी सहायता योजना बनाने के लिए इन विवरणों का उपयोग कर सकता है। मेरी सहमति के बिना यह जानकारी Zolo के बाहर साझा नहीं की जाएगी।",
    optionalHead: "वैकल्पिक",
    womenLed: "मेरा व्यवसाय एक महिला चलाती है", womenLedHint: "महिला उद्यमी कार्यक्रम और “महिला-नेतृत्व” फ़िल्टर के लिए। सभी आवेदनों की पात्रता एक जैसी जाँची जाती है।",
    listing: "Zolo द्वारा सत्यापन के बाद मेरा व्यवसाय Zolo मार्केटप्लेस पर दिखाएँ", listingHint: "व्यवसाय का नाम, श्रेणी, शहर और उत्पादों की तस्वीरें दिखेंगी — आपका नाम, फ़ोन या पता कभी नहीं। आप इसे कभी भी बंद कर सकते हैं।",
    listingTrackTitle: "मार्केटप्लेस लिस्टिंग", listingOn: "आपने लिस्टिंग की अनुमति दी है। सत्यापन के बाद Zolo आपका स्टोर प्रकाशित करेगा।", listingOff: "आपने लिस्टिंग की अनुमति नहीं दी है। इससे आपके आवेदन पर कोई असर नहीं पड़ता।",
    listingLive: "आपका स्टोर लाइव है।", listingHidden: "आपका स्टोर छिपा हुआ है।", viewStore: "अपना स्टोर देखें", allowListing: "लिस्टिंग की अनुमति दें", stopListing: "मेरी लिस्टिंग बंद करें",
    next: "आगे बढ़ें", back: "पीछे", submit: "आवेदन जमा करें", submitting: "जमा हो रहा है…", signInNote: "जमा करते समय आपसे साइन इन करने या मुफ़्त Zolo खाता बनाने को कहा जाएगा, ताकि आप अपना आवेदन देख सकें।",
    fix: "कृपया ये जवाब जाँचें:", required: "कृपया यह भरें", badName: "अपना पूरा नाम लिखें", badMobile: "10 अंकों का मोबाइल नंबर लिखें, जैसे 98765 43210", badEmail: "सही ईमेल लिखें, जैसे name@example.com", badPin: "6 अंकों का पिन कोड लिखें", badCity: "अपना शहर या गाँव लिखें", pickState: "अपना राज्य चुनें",
    pickCategory: "आप क्या बनाते या बेचते हैं, चुनें", shortDescription: "अपने आइडिया या व्यवसाय के बारे में कुछ शब्द लिखें", pickService: "कम से कम एक सेवा चुनें", pickChallenge: "अपनी सबसे बड़ी चुनौती चुनें", agree: "कृपया बॉक्स पर टिक करें ताकि हम संपर्क कर सकें",
    doneTitle: "आपका आवेदन मिल गया।", doneBody: "यह नंबर संभाल कर रखें। समन्वयक आपके मोबाइल पर कॉल करेंगे।", yourNumber: "आवेदन संख्या",
    track: "आपका आवेदन", progress: "प्रगति", submittedOn: "जमा किया", withdraw: "आवेदन वापस लें", withdrawConfirm: "यह आवेदन वापस लें? आप बाद में फिर आवेदन कर सकते हैं।",
    photosTitle: "उत्पादों की तस्वीरें", uploadFailed: (n: string) => `${n} अपलोड नहीं हो सका`, openAlready: "आपका एक आवेदन पहले से हमारे पास है। उसकी प्रगति नीचे है।", applyAgain: "नया आवेदन शुरू करें", backToPage: "मार्केटप्लेस पर वापस",
    tooMany: "अधिकतम 4 तस्वीरें जोड़ सकते हैं", tooBig: (n: string) => `${n} 10 MB से बड़ी है`, badType: (n: string) => `${n} JPG, PNG या WebP नहीं है`,
    programError: "फ़ॉर्म के विकल्प लोड नहीं हो सके।", now: "अभी",
    notAsked: "हम क्या नहीं माँगते", notAskedBody: "आधार, पैन, बैंक विवरण या कोई दस्तावेज़ नहीं। अगर आगे किसी चरण में ज़रूरत हो, तो समन्वयक पहले बताएँगे कि क्यों।",
    next3: "आगे क्या होगा", next3Items: ["आपको तुरंत एक आवेदन संख्या मिलेगी।", "समन्वयक आपकी चुनी भाषा में आपको कॉल करेंगे।", "मिलकर तय करेंगे कि आपके व्यवसाय को पहले क्या चाहिए।"],
  },
} as const;

const JOURNEY_KEYS: Journey[] = ["IDEA", "BUSINESS", "SUPPORT"];
const isJourney = (v: string | null): v is Journey => JOURNEY_KEYS.includes(v as Journey);
const MOBILE_RE = /^(?:\+91[-\s]?|91|0)?[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILES = 4;
const MAX_BYTES = 10 * 1024 * 1024;
/** Resource requests are asked when the applicant needs support or chose resources/funding. */
const wantsResources = (f: ApplicationInput) => f.journey === "SUPPORT" || f.supportNeeded.includes("resources") || f.supportNeeded.includes("funding");

const blank: ApplicationInput = {
  fullName: "", mobile: "", email: "", cityOrVillage: "", state: "", pincode: "", preferredLanguage: "en",
  journey: "IDEA", businessName: "", productCategory: "", description: "", supportNeeded: [], challenge: "", budgetRange: "",
  resourceNeeds: [], resourceDetails: "", womenLed: false, listingConsent: false, consent: false,
};

const readAsBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// Field id for each server/client error key, so the summary can link to it.
const FIELD_IDS: Record<string, string> = {
  fullName: "z4-name", mobile: "z4-mobile", email: "z4-email", cityOrVillage: "z4-city", state: "z4-state", pincode: "z4-pin",
  journey: "z4-journey", productCategory: "z4-category", description: "z4-description", supportNeeded: "z4-services",
  challenge: "z4-challenge", budgetRange: "z4-budget", resourceNeeds: "z4-resources", consent: "z4-consent",
};

export default function StartupHandApply() {
  const [params] = useSearchParams();
  const { user, isAuthenticated, authReady } = useAuthSession();
  const guard = useAuthGuard();

  const [lang, setLangState] = useState<Lang>(() => {
    const q = params.get("lang");
    if (q === "hi" || q === "en") return q;
    try { const saved = localStorage.getItem(LANG_KEY); if (saved === "hi" || saved === "en") return saved; } catch { /* storage unavailable */ }
    return "en";
  });
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ } };
  const t = T[lang];

  const [program, setProgram] = useState<{ status: "loading" | "ready" | "error"; data: Program | null }>({ status: "loading", data: null });
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<ApplicationInput>(() => ({
    ...blank,
    preferredLanguage: lang,
    journey: isJourney(params.get("journey")) ? (params.get("journey") as Journey) : "IDEA",
    supportNeeded: (params.get("support") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    // "Join the Women Entrepreneur Program" pre-ticks the (optional) declaration; listing consent is never pre-ticked.
    womenLed: params.get("women") === "1",
  }));
  const formRef = useRef(form);
  formRef.current = form;
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitState, setSubmitState] = useState<{ status: "idle" | "submitting" | "error"; message?: string }>({ status: "idle" });
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [mine, setMine] = useState<{ status: "idle" | "loading" | "ready" | "error"; apps: Application[]; message?: string }>({ status: "idle", apps: [] });
  const [justSubmitted, setJustSubmitted] = useState<Application | null>(null);
  const [forceNew, setForceNew] = useState(false);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const prev = document.title;
    document.title = "Join — Zolo Marketplace";
    return () => { document.title = prev; };
  }, []);

  const loadProgram = () => {
    setProgram({ status: "loading", data: null });
    applicationsApi.program()
      .then((p) => {
        setProgram({ status: "ready", data: p });
        // Drop any ?support= key the server does not know.
        setForm((f) => ({ ...f, supportNeeded: f.supportNeeded.filter((k) => p.supportOptions.some((o) => o.key === k)) }));
      })
      .catch(() => setProgram({ status: "error", data: null }));
  };
  useEffect(loadProgram, []);

  // Prefill from the signed-in profile once (never overwrite what was typed).
  useEffect(() => {
    if (!user) return;
    setForm((f) => ({
      ...f,
      fullName: f.fullName || [user.firstName, user.lastName].filter(Boolean).join(" "),
      mobile: f.mobile || (user.phone ?? ""),
      email: f.email || (user.email && !user.email.endsWith(".invalid") ? user.email : ""),
      state: f.state || (user.state ?? ""),
    }));
  }, [user]);

  const loadMine = () => {
    setMine((m) => ({ ...m, status: "loading" }));
    applicationsApi.listMine()
      .then((r) => setMine({ status: "ready", apps: r.applications }))
      .catch((e) => setMine({ status: "error", apps: [], message: e instanceof Error ? e.message : "Could not load your application" }));
  };
  useEffect(() => {
    if (!authReady) return;
    if (!isAuthenticated) { setMine({ status: "idle", apps: [] }); return; }
    loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, isAuthenticated]);

  const openApp = useMemo(() => mine.apps.find((a) => STATUS_FLOW.includes(a.status)) ?? null, [mine.apps]);
  const latestClosed = useMemo(() => (openApp ? null : mine.apps[0] ?? null), [mine.apps, openApp]);

  const set = <K extends keyof ApplicationInput>(k: K, v: ApplicationInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => { const { [k as string]: _d, ...rest } = e; return rest; });
  };
  const toggle = (k: "supportNeeded" | "resourceNeeds", key: string) =>
    set(k, form[k].includes(key) ? form[k].filter((x) => x !== key) : [...form[k], key]);

  const validateStep1 = (f: ApplicationInput) => {
    const e: Record<string, string> = {};
    if (f.fullName.trim().length < 2) e.fullName = t.badName;
    if (!MOBILE_RE.test(f.mobile.replace(/\s/g, ""))) e.mobile = t.badMobile;
    if (f.email && !EMAIL_RE.test(f.email.trim())) e.email = t.badEmail;
    if (f.cityOrVillage.trim().length < 2) e.cityOrVillage = t.badCity;
    if (!f.state) e.state = t.pickState;
    if (!/^[1-9]\d{5}$/.test(f.pincode.trim())) e.pincode = t.badPin;
    return e;
  };
  const validateStep2 = (f: ApplicationInput) => {
    const e: Record<string, string> = {};
    if (!f.productCategory) e.productCategory = t.pickCategory;
    if (f.description.trim().length < 10) e.description = t.shortDescription;
    if (f.supportNeeded.length === 0) e.supportNeeded = t.pickService;
    if (!f.challenge) e.challenge = t.pickChallenge;
    if (!f.consent) e.consent = t.agree;
    return e;
  };

  const focusSummary = () => window.setTimeout(() => errorSummaryRef.current?.focus(), 0);

  const next = () => {
    const e = validateStep1(form);
    setErrors(e);
    if (Object.keys(e).length) return focusSummary();
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
    window.setTimeout(() => headingRef.current?.focus(), 50);
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const errs: string[] = [];
    const accepted: File[] = [...files];
    for (const f of Array.from(list)) {
      if (accepted.length >= MAX_FILES) { errs.push(t.tooMany); break; }
      if (!ACCEPTED.includes(f.type)) { errs.push(t.badType(f.name)); continue; }
      if (f.size > MAX_BYTES) { errs.push(t.tooBig(f.name)); continue; }
      accepted.push(f);
    }
    setFiles(accepted);
    setUploadErrors(errs);
  };

  const reallySubmit = async () => {
    const f = formRef.current;
    setSubmitState({ status: "submitting" });
    try {
      const resources = wantsResources(f);
      const created = await applicationsApi.create({
        ...f,
        fullName: f.fullName.trim(), mobile: f.mobile.trim(), email: f.email.trim(), cityOrVillage: f.cityOrVillage.trim(), pincode: f.pincode.trim(),
        businessName: f.journey === "BUSINESS" ? f.businessName.trim() : "",
        description: f.description.trim(),
        supportNeeded: Array.from(new Set(f.supportNeeded)),
        budgetRange: f.budgetRange || (null as unknown as string),
        resourceNeeds: resources ? Array.from(new Set(f.resourceNeeds)) : [],
        resourceDetails: resources ? f.resourceDetails.trim() : "",
      });
      const failed: string[] = [];
      let latest = created;
      for (const file of files) {
        try {
          await applicationsApi.attachFile(created.id, { fileName: file.name, mime: file.type, dataBase64: await readAsBase64(file) });
        } catch { failed.push(t.uploadFailed(file.name)); }
      }
      if (files.length) { try { latest = await applicationsApi.getMine(created.id); } catch { /* keep created */ } }
      setUploadErrors(failed);
      setJustSubmitted(latest);
      setSubmitState({ status: "idle" });
      setMine((m) => ({ status: "ready", apps: [latest, ...m.apps.filter((a) => a.id !== latest.id)] }));
      window.scrollTo({ top: 0, behavior: "smooth" });
      window.setTimeout(() => headingRef.current?.focus(), 50);
    } catch (err) {
      if (err instanceof ApiError && err.code === "HAS_OPEN_APPLICATION") {
        setSubmitState({ status: "idle" });
        setForceNew(false);
        loadMine();
        return;
      }
      if (err instanceof ApiError && err.issues?.length) {
        const e = Object.fromEntries(err.issues.map((i) => [i.path.split(".")[0], i.message]));
        setErrors(e);
        if (Object.keys(e).some((k) => ["fullName", "mobile", "email", "cityOrVillage", "state", "pincode"].includes(k))) setStep(1);
        setSubmitState({ status: "idle" });
        focusSummary();
        return;
      }
      setSubmitState({ status: "error", message: err instanceof Error ? err.message : "Something went wrong. Please try again." });
    }
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const e = validateStep2(form);
    setErrors(e);
    if (Object.keys(e).length) return focusSummary();
    guard(() => { void reallySubmit(); }, { label: "submit your Marketplace application", tab: "register" });
  };

  const withdraw = async (a: Application) => {
    if (!window.confirm(t.withdrawConfirm)) return;
    try {
      const updated = await applicationsApi.withdraw(a.id);
      setMine((m) => ({ ...m, apps: m.apps.map((x) => (x.id === updated.id ? updated : x)) }));
      if (justSubmitted?.id === updated.id) setJustSubmitted(updated);
    } catch (err) {
      setSubmitState({ status: "error", message: err instanceof Error ? err.message : "Could not withdraw" });
    }
  };

  const [consentBusy, setConsentBusy] = useState(false);
  const toggleListing = async (a: Application, consent: boolean) => {
    setConsentBusy(true);
    try {
      const updated = await applicationsApi.setListingConsent(a.id, consent);
      setMine((m) => ({ ...m, apps: m.apps.map((x) => (x.id === updated.id ? updated : x)) }));
      if (justSubmitted?.id === updated.id) setJustSubmitted(updated);
    } catch (err) {
      setSubmitState({ status: "error", message: err instanceof Error ? err.message : "Could not update" });
    } finally { setConsentBusy(false); }
  };

  const label = (opt: Pick<ProgramOption, "label" | "hi">) => (lang === "hi" && opt.hi ? opt.hi : opt.label);
  const p = program.data;
  const errorList = Object.entries(errors);

  const showTracking = !forceNew && authReady && isAuthenticated && (justSubmitted || openApp);
  const trackingApp = justSubmitted ?? openApp;
  const journeyOpt = (j: Journey) => p?.journeys.find((x) => x.key === j);

  return (
    <main className="section-sm" lang={lang === "hi" ? "hi" : undefined}>
      <div className="shell">
        <Breadcrumb items={[{ label: t.crumbs[0], to: "/marketplace" }, { label: t.crumbs[1] }]} />

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">{t.eyebrow}</p>
            <h1 ref={headingRef} tabIndex={-1} className="h2 mt-2 text-dark-900 outline-none">{showTracking ? t.track : step === 1 ? t.title1 : t.title2}</h1>
            {!showTracking && <p className="lead mt-2 max-w-xl">{t.intro}</p>}
          </div>
          <div role="group" aria-label={t.lang} className="inline-flex self-start rounded-input border border-dark-200 p-1 sm:self-auto">
            {(["hi", "en"] as Lang[]).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} lang={l} onClick={() => { setLang(l); set("preferredLanguage", l); }}
                className={`min-h-11 rounded-lg px-4 text-[15px] font-semibold ${lang === l ? "bg-green-500 text-white" : "text-dark-700 hover:bg-dark-50"}`}>
                {l === "hi" ? "हिंदी" : "English"}
              </button>
            ))}
          </div>
        </div>

        {mine.status === "error" && <div className="mt-6"><ErrorState message={mine.message} onRetry={loadMine} /></div>}

        {showTracking && trackingApp ? (
          <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
            <div className="card p-5 sm:p-7">
              {justSubmitted && (
                <div role="status" className="mb-6 rounded-card border border-green-200 bg-green-50 p-4">
                  <p className="flex items-center gap-2 text-base font-bold text-green-800"><Check className="h-5 w-5" aria-hidden /> {t.doneTitle}</p>
                  <p className="mt-1 text-[15px] text-green-800">{t.doneBody}</p>
                </div>
              )}
              {!justSubmitted && <p className="mb-5 text-[15px] text-dark-600">{t.openAlready}</p>}
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-dark-500">{t.yourNumber}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-dark-900 sm:text-3xl">{trackingApp.applicationNumber}</p>
              <p className="mt-1 text-[15px] text-dark-600">
                {t.submittedOn} {fmtDate(trackingApp.createdAt)}{journeyOpt(trackingApp.journey) ? ` · ${label(journeyOpt(trackingApp.journey)!)}` : ""}
              </p>

              <h2 className="mt-7 text-base font-bold text-dark-900">{t.progress}</h2>
              <StatusTimeline app={trackingApp} lang={lang} nowLabel={t.now} />

              <div className="mt-6 rounded-card border border-dark-200 p-4">
                <h2 className="text-base font-bold text-dark-900">{t.listingTrackTitle}</h2>
                <p className="mt-1 text-[15px] text-dark-700">
                  {trackingApp.listing?.status === "PUBLISHED" && trackingApp.listingConsent ? t.listingLive
                    : trackingApp.listing?.status === "HIDDEN" ? t.listingHidden
                    : trackingApp.listingConsent ? t.listingOn : t.listingOff}
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {trackingApp.listing?.status === "PUBLISHED" && trackingApp.listingConsent && (
                    <Link to={`/marketplace/business/${encodeURIComponent(trackingApp.listing.slug)}`} className="btn btn-outline btn-sm">{t.viewStore}</Link>
                  )}
                  {!["REJECTED", "WITHDRAWN"].includes(trackingApp.status) && (
                    <button type="button" disabled={consentBusy} onClick={() => toggleListing(trackingApp, !trackingApp.listingConsent)}
                      className={`btn btn-sm ${trackingApp.listingConsent ? "btn-ghost text-red-700 hover:bg-red-50" : "btn-outline"}`}>
                      {trackingApp.listingConsent ? t.stopListing : t.allowListing}
                    </button>
                  )}
                </div>
              </div>

              {trackingApp.files.length > 0 && (
                <div className="mt-6">
                  <h2 className="text-base font-bold text-dark-900">{t.photosTitle}</h2>
                  <ul className="mt-2 flex flex-wrap gap-2">{trackingApp.files.map((f) => <li key={f.id} className="chip">{f.fileName}</li>)}</ul>
                </div>
              )}
              {uploadErrors.length > 0 && <ul role="alert" className="mt-3 text-sm font-semibold text-red-600">{uploadErrors.map((e) => <li key={e}>{e}</li>)}</ul>}
              {submitState.status === "error" && <p role="alert" className="mt-3 text-sm font-semibold text-red-600">{submitState.message}</p>}

              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/marketplace" className="btn btn-outline"><ArrowLeft className="h-4 w-4" aria-hidden /> {t.backToPage}</Link>
                {trackingApp.canWithdraw && (
                  <button type="button" onClick={() => withdraw(trackingApp)} className="btn btn-ghost text-red-700 hover:bg-red-50">{t.withdraw}</button>
                )}
              </div>
            </div>
            <Aside t={t} />
          </div>
        ) : (
          <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
            <form onSubmit={submit} noValidate className="card p-5 sm:p-7" aria-describedby="z4-step-label">
              {latestClosed && !forceNew && (
                <p className="mb-5 rounded-input bg-cream-100 px-4 py-3 text-sm text-dark-700">
                  {latestClosed.applicationNumber} · {STATUS_LABEL[latestClosed.status][lang]} · {fmtDate(latestClosed.createdAt)}
                </p>
              )}
              <div className="flex items-center justify-between gap-4">
                <p id="z4-step-label" className="text-sm font-bold text-green-600">{t.stepOf(step)}</p>
                <ol className="flex gap-1.5" aria-hidden>
                  {[1, 2].map((n) => <li key={n} className={`h-1.5 w-10 rounded-full ${n <= step ? "bg-green-500" : "bg-dark-200"}`} />)}
                </ol>
              </div>

              {errorList.length > 0 && (
                <div ref={errorSummaryRef} tabIndex={-1} role="alert" className="mt-4 rounded-input border border-red-200 bg-red-50 px-4 py-3 text-[15px] text-red-700 outline-none focus:ring-2 focus:ring-red-300">
                  <p className="font-bold">{t.fix}</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {errorList.map(([k, v]) => <li key={k}><a href={`#${FIELD_IDS[k] ?? k}`} className="underline">{v}</a></li>)}
                  </ul>
                </div>
              )}

              {step === 1 ? (
                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <Field label={t.fullName} htmlFor="z4-name" required error={errors.fullName}>
                    <Input id="z4-name" value={form.fullName} onChange={(e) => set("fullName", e.target.value)} autoComplete="name" aria-invalid={Boolean(errors.fullName)} />
                  </Field>
                  <Field label={t.mobile} htmlFor="z4-mobile" required hint={t.mobileHint} error={errors.mobile}>
                    <Input id="z4-mobile" type="tel" inputMode="tel" value={form.mobile} onChange={(e) => set("mobile", e.target.value)} autoComplete="tel" aria-invalid={Boolean(errors.mobile)} />
                  </Field>
                  <Field label={t.email} htmlFor="z4-email" hint={t.optional} error={errors.email} className="sm:col-span-2">
                    <Input id="z4-email" type="email" inputMode="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" aria-invalid={Boolean(errors.email)} />
                  </Field>
                  <Field label={t.city} htmlFor="z4-city" required error={errors.cityOrVillage}>
                    <Input id="z4-city" value={form.cityOrVillage} onChange={(e) => set("cityOrVillage", e.target.value)} autoComplete="address-level2" aria-invalid={Boolean(errors.cityOrVillage)} />
                  </Field>
                  <Field label={t.state} htmlFor="z4-state" required error={errors.state}>
                    <Select id="z4-state" value={form.state} onChange={(e) => set("state", e.target.value)} autoComplete="address-level1" aria-invalid={Boolean(errors.state)}>
                      <option value="">{t.chooseState}</option>
                      {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </Select>
                  </Field>
                  <Field label={t.pincode} htmlFor="z4-pin" required hint={t.pinHint} error={errors.pincode}>
                    <Input id="z4-pin" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => set("pincode", e.target.value.replace(/\D/g, ""))} autoComplete="postal-code" aria-invalid={Boolean(errors.pincode)} />
                  </Field>
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold text-dark-800">{t.preferred}</legend>
                    <div className="flex gap-2">
                      {(["hi", "en"] as Lang[]).map((l) => (
                        <label key={l} className={`chip !h-11 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-green-500 ${form.preferredLanguage === l ? "chip-active" : ""}`}>
                          <input type="radio" name="preferredLanguage" value={l} checked={form.preferredLanguage === l} onChange={() => set("preferredLanguage", l)} className="sr-only" />
                          {l === "hi" ? t.hindi : t.english}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <div className="flex justify-end sm:col-span-2">
                    <Button type="button" variant="green" size="lg" onClick={next} className="w-full sm:w-auto">{t.next} <ArrowRight className="h-4 w-4" aria-hidden /></Button>
                  </div>
                </div>
              ) : program.status === "error" ? (
                <div className="mt-6"><ErrorState message={t.programError} onRetry={loadProgram} /></div>
              ) : (
                <div className="mt-6 grid gap-6 sm:grid-cols-2">
                  <fieldset id="z4-journey" className="sm:col-span-2">
                    <legend className="mb-2 text-sm font-semibold text-dark-800">{t.journey}</legend>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {(p?.journeys ?? []).map((j) => {
                        const on = form.journey === j.key;
                        return (
                          <label key={j.key} className={`cursor-pointer rounded-card border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-green-500 ${on ? "border-green-500 bg-green-50" : "border-dark-200 hover:border-dark-400"}`}>
                            <input type="radio" name="journey" value={j.key} checked={on} onChange={() => set("journey", j.key)} className="sr-only" />
                            <span className="flex items-start gap-2.5">
                              <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-green-500 bg-green-500" : "border-dark-300"}`}>{on && <Check className="h-3 w-3 text-white" />}</span>
                              <span>
                                <span className="block text-[15px] font-bold text-dark-900">{label(j)}</span>
                                <span className="mt-0.5 block text-sm leading-relaxed text-dark-600">{lang === "hi" ? j.hintHi : j.hint}</span>
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {form.journey === "BUSINESS" && (
                    <Field label={t.businessName} htmlFor="z4-bizname" hint={t.optional}>
                      <Input id="z4-bizname" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} autoComplete="organization" />
                    </Field>
                  )}
                  <Field label={t.category} htmlFor="z4-category" required error={errors.productCategory} className={form.journey === "BUSINESS" ? "" : "sm:col-span-2 sm:max-w-sm"}>
                    <Select id="z4-category" value={form.productCategory} onChange={(e) => set("productCategory", e.target.value)} aria-invalid={Boolean(errors.productCategory)}>
                      <option value="">{t.chooseCategory}</option>
                      {(p?.productCategories ?? []).map((c) => <option key={c.key} value={c.key}>{label(c)}</option>)}
                    </Select>
                  </Field>
                  <Field label={t.description} htmlFor="z4-description" required hint={t.descriptionHint} error={errors.description} className="sm:col-span-2">
                    <Textarea id="z4-description" rows={3} maxLength={1000} value={form.description} onChange={(e) => set("description", e.target.value)} aria-invalid={Boolean(errors.description)} />
                  </Field>

                  <fieldset id="z4-services" className="sm:col-span-2" aria-describedby={errors.supportNeeded ? "z4-services-err" : "z4-services-hint"}>
                    <legend className="text-sm font-semibold text-dark-800">{t.services} <span className="text-red-600" aria-hidden>*</span></legend>
                    <p id="z4-services-hint" className="mb-2 mt-0.5 text-sm text-dark-500">{t.servicesHint}</p>
                    <div className="flex flex-wrap gap-2">
                      {(p?.supportOptions ?? []).map((o) => {
                        const on = form.supportNeeded.includes(o.key);
                        return (
                          <label key={o.key} className={`chip !h-11 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-green-500 ${on ? "chip-active" : ""}`}>
                            <input type="checkbox" checked={on} onChange={() => toggle("supportNeeded", o.key)} className="sr-only" />
                            {on && <Check className="h-3.5 w-3.5" aria-hidden />}{label(o)}
                          </label>
                        );
                      })}
                    </div>
                    {errors.supportNeeded && <p id="z4-services-err" className="mt-1.5 text-sm font-semibold text-red-600">{errors.supportNeeded}</p>}
                  </fieldset>

                  {wantsResources(form) && (
                    <fieldset id="z4-resources" className="rounded-card border border-dark-200 bg-cream-50 p-4 sm:col-span-2 sm:p-5">
                      <legend className="sr-only">{t.resources}</legend>
                      <p aria-hidden className="text-sm font-semibold text-dark-800">{t.resources}</p>
                      <p className="mb-3 mt-0.5 text-sm text-dark-600">{t.resourcesHint}</p>
                      <div className="flex flex-wrap gap-2">
                        {(p?.resourceNeeds ?? []).map((o) => {
                          const on = form.resourceNeeds.includes(o.key);
                          return (
                            <label key={o.key} className={`chip !h-11 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-green-500 ${on ? "chip-active" : ""}`}>
                              <input type="checkbox" checked={on} onChange={() => toggle("resourceNeeds", o.key)} className="sr-only" />
                              {on && <Check className="h-3.5 w-3.5" aria-hidden />}{label(o)}
                            </label>
                          );
                        })}
                      </div>
                      {form.resourceNeeds.length > 0 && (
                        <Field label={t.resourceDetails} htmlFor="z4-resource-details" hint={`${t.optional} · ${t.resourceDetailsHint}`} className="mt-4">
                          <Textarea id="z4-resource-details" rows={2} maxLength={1000} value={form.resourceDetails} onChange={(e) => set("resourceDetails", e.target.value)} />
                        </Field>
                      )}
                    </fieldset>
                  )}

                  <Field label={t.challenge} htmlFor="z4-challenge" required error={errors.challenge}>
                    <Select id="z4-challenge" value={form.challenge} onChange={(e) => set("challenge", e.target.value)} aria-invalid={Boolean(errors.challenge)}>
                      <option value="">{t.chooseChallenge}</option>
                      {(p?.challenges ?? []).map((c) => <option key={c.key} value={c.key}>{label(c)}</option>)}
                    </Select>
                  </Field>
                  <Field label={t.budget} htmlFor="z4-budget" hint={t.budgetHint}>
                    <Select id="z4-budget" value={form.budgetRange} onChange={(e) => set("budgetRange", e.target.value)}>
                      <option value="">{t.chooseBudget}</option>
                      {(p?.budgetRanges ?? []).map((b) => <option key={b.key} value={b.key}>{label(b)}</option>)}
                    </Select>
                  </Field>

                  <div className="sm:col-span-2">
                    <p className="text-sm font-semibold text-dark-800">{t.photos}</p>
                    <p className="text-sm text-dark-500">{t.photosHint}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <label className="btn btn-outline cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-green-500">
                        <Upload className="h-4 w-4" aria-hidden /> {t.addPhotos}
                        <input type="file" accept={ACCEPTED.join(",")} multiple className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
                      </label>
                      {files.map((f) => (
                        <span key={f.name + f.size} className="chip !h-11 gap-1">
                          <span className="max-w-[12rem] truncate">{f.name}</span>
                          <button type="button" aria-label={`${t.remove} ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))} className="-mr-2 flex h-9 w-9 items-center justify-center rounded-full hover:bg-dark-100"><X className="h-4 w-4" aria-hidden /></button>
                        </span>
                      ))}
                    </div>
                    {uploadErrors.length > 0 && <ul className="mt-1 text-sm font-semibold text-red-600">{uploadErrors.map((e) => <li key={e}>{e}</li>)}</ul>}
                  </div>

                  <fieldset className="space-y-3 rounded-card border border-dark-200 p-4 sm:col-span-2">
                    <legend className="px-1 text-sm font-semibold text-dark-800">{t.optionalHead}</legend>
                    {([["womenLed", t.womenLed, t.womenLedHint], ["listingConsent", t.listing, t.listingHint]] as const).map(([k, l, h]) => (
                      <label key={k} className="flex items-start gap-3 text-[15px] leading-relaxed text-dark-800">
                        <input id={`z4-${k}`} type="checkbox" checked={form[k]} onChange={(e) => set(k, e.target.checked)} aria-describedby={`z4-${k}-hint`} className="mt-1 h-5 w-5 shrink-0 accent-green-600" />
                        <span><span className="font-semibold">{l}</span><span id={`z4-${k}-hint`} className="mt-0.5 block text-sm text-dark-500">{h}</span></span>
                      </label>
                    ))}
                  </fieldset>

                  <div className="sm:col-span-2">
                    <label className="flex items-start gap-3 text-[15px] leading-relaxed text-dark-700">
                      <input id="z4-consent" type="checkbox" checked={form.consent} onChange={(e) => set("consent", e.target.checked)} aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? "z4-consent-err" : undefined} className="mt-1 h-5 w-5 shrink-0 accent-green-600" />
                      <span>{t.consent}</span>
                    </label>
                    {errors.consent && <p id="z4-consent-err" className="mt-1 text-sm font-semibold text-red-600">{errors.consent}</p>}
                  </div>
                  {submitState.status === "error" && <p role="alert" className="text-[15px] font-semibold text-red-600 sm:col-span-2">{submitState.message}</p>}
                  {!isAuthenticated && <p className="text-sm text-dark-600 sm:col-span-2">{t.signInNote}</p>}
                  <div className="flex flex-col-reverse gap-3 sm:col-span-2 sm:flex-row sm:justify-between">
                    <Button type="button" variant="outline" size="lg" onClick={() => { setStep(1); setErrors({}); }}><ArrowLeft className="h-4 w-4" aria-hidden /> {t.back}</Button>
                    <Button type="submit" variant="primary" size="lg" disabled={submitState.status === "submitting" || program.status !== "ready"}>
                      {submitState.status === "submitting" ? t.submitting : t.submit}
                    </Button>
                  </div>
                </div>
              )}
            </form>
            <div className="space-y-4">
              <Aside t={t} />
              {latestClosed && !forceNew && (
                <button type="button" onClick={() => setForceNew(true)} className="min-h-11 text-[15px] font-bold text-green-600 underline">{t.applyAgain}</button>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function Aside({ t }: { t: (typeof T)[Lang] }) {
  return (
    <aside className="space-y-4">
      <div className="rounded-card border border-dark-200 bg-white p-5">
        <h2 className="text-base font-bold text-dark-900">{t.next3}</h2>
        <ol className="mt-3 space-y-3">
          {t.next3Items.map((s, i) => (
            <li key={s} className="flex gap-3 text-[15px] leading-relaxed text-dark-700">
              <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-50 text-sm font-bold text-green-600">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      </div>
      <div className="rounded-card bg-navy-900 p-5 text-white">
        <p className="flex items-center gap-2 text-sm font-bold text-green-300"><ShieldCheck className="h-4 w-4" aria-hidden /> {t.notAsked}</p>
        <p className="mt-2 text-[15px] leading-relaxed text-white/85">{t.notAskedBody}</p>
      </div>
    </aside>
  );
}

function StatusTimeline({ app, lang, nowLabel }: { app: Application; lang: Lang; nowLabel: string }) {
  const terminal = !STATUS_FLOW.includes(app.status);
  const reachedIdx = terminal
    ? Math.max(0, ...app.history.map((h) => STATUS_FLOW.indexOf(h.toStatus)).filter((i) => i >= 0))
    : STATUS_FLOW.indexOf(app.status);
  const when = (s: string) => app.history.find((h) => h.toStatus === s)?.createdAt;
  return (
    <ol className="mt-3">
      {STATUS_FLOW.map((s, i) => {
        const done = i <= reachedIdx;
        const current = !terminal && i === reachedIdx;
        const at = when(s);
        return (
          <li key={s} className="relative flex gap-3 pb-4 last:pb-0" aria-current={current ? "step" : undefined}>
            {i < STATUS_FLOW.length - 1 && <span aria-hidden className={`absolute left-[11px] top-6 h-full w-0.5 ${i < reachedIdx ? "bg-green-500" : "bg-dark-200"}`} />}
            <span aria-hidden className={`relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${done ? "border-green-500 bg-green-500" : "border-dark-300 bg-white"}`}>
              {done && <Check className="h-3.5 w-3.5 text-white" />}
            </span>
            <span>
              <span className={`block text-[15px] ${current ? "font-bold text-dark-900" : done ? "font-semibold text-dark-800" : "text-dark-500"}`}>
                {STATUS_LABEL[s][lang]}{current && <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-green-700">{nowLabel}</span>}
              </span>
              {at && <span className="block text-sm text-dark-500">{fmtDate(at)}</span>}
            </span>
          </li>
        );
      })}
      {terminal && (
        <li className="flex gap-3 border-t border-dark-200 pt-3">
          <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-dark-400 bg-dark-100"><X className="h-3.5 w-3.5 text-dark-600" /></span>
          <span>
            <span className="block text-[15px] font-bold text-dark-900">{STATUS_LABEL[app.status][lang]}</span>
            {app.rejectionReason && <span className="block text-[15px] text-dark-600">{app.rejectionReason}</span>}
            {app.closedAt && <span className="block text-sm text-dark-500">{fmtDate(app.closedAt)}</span>}
          </span>
        </li>
      )}
    </ol>
  );
}
