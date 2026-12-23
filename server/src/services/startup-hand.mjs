// Zolo Marketplace (formerly "Z4 Startup Hand"): entrepreneur applications and
// partner enquiries. API path and table names are unchanged on purpose.
// Helping Hand is the resource-and-funding-support strand (journey SUPPORT and
// the resource requests on any application).
//
//   public  : programme vocabulary, partner / mentor / sponsor enquiries
//   owner   : create / read / withdraw own application, attach product photos
//   admin   : queue, status transitions, coordinator assignment
//
// Identity comes from the session. A foreign application returns null here
// and 404s at the route, so the API never confirms another applicant's number.
// Nothing sensitive is collected: no Aadhaar, PAN, bank or identity documents.
// No money moves: sponsor interest is recorded, never collected.
import { z } from "zod";
import { prisma } from "../lib/prisma.mjs";
import { badRequest, conflict, forbidden, notFound } from "../lib/http.mjs";
import { putPrivate, readPrivate } from "../lib/storage.mjs";
import { recordEvent, notifyRoles } from "./events.mjs";
import { dispatch } from "./notification-service.mjs";

// ---------------------------------------------------------------------------
// Programme vocabulary — the single source for both the API and the UI.
// Hindi labels are gender-neutral: Z4 is open to everyone.
// ---------------------------------------------------------------------------

export const JOURNEYS = [
  { key: "IDEA", label: "I have an idea", hi: "मेरे पास एक आइडिया है", hint: "A skill or idea, not selling yet", hintHi: "हुनर या आइडिया है, अभी बेचना शुरू नहीं किया" },
  { key: "BUSINESS", label: "I have a business", hi: "मेरा व्यवसाय है", hint: "Already selling, want to grow", hintHi: "पहले से बेचते हैं, आगे बढ़ना है" },
  { key: "SUPPORT", label: "I need support", hi: "मुझे सहायता चाहिए", hint: "Guidance, resources, mentorship or funding help", hintHi: "मार्गदर्शन, संसाधन, मेंटरशिप या फंडिंग सहायता" },
];

// "Services required" — the four Z4 services first, then Helping Hand support.
export const SUPPORT_OPTIONS = [
  { key: "branding", label: "Branding", hi: "ब्रांडिंग" },
  { key: "packaging", label: "Packaging", hi: "पैकेजिंग" },
  { key: "promotion", label: "Promotion", hi: "प्रचार" },
  { key: "export", label: "Export guidance", hi: "निर्यात मार्गदर्शन" },
  { key: "guidance", label: "Business guidance", hi: "व्यवसाय मार्गदर्शन" },
  { key: "mentorship", label: "Mentorship", hi: "मेंटरशिप" },
  { key: "training", label: "Training", hi: "प्रशिक्षण" },
  { key: "resources", label: "Equipment or raw materials", hi: "उपकरण या कच्चा माल" },
  { key: "funding", label: "Funding or sponsorship help", hi: "फंडिंग या प्रायोजन सहायता" },
  { key: "starter_kit", label: "Starter support", hi: "स्टार्टर सहायता" },
  { key: "marketplace", label: "Selling on the Zolo marketplace", hi: "ज़ोलो मार्केटप्लेस पर बेचना" },
];

// Helping Hand resource requests (Section 8 of the brief).
export const RESOURCE_NEEDS = [
  { key: "machinery", label: "Machinery", hi: "मशीनरी" },
  { key: "equipment", label: "Business equipment", hi: "व्यवसाय उपकरण" },
  { key: "raw_materials", label: "Raw materials", hi: "कच्चा माल" },
  { key: "packaging", label: "Packaging", hi: "पैकेजिंग" },
  { key: "branding", label: "Branding", hi: "ब्रांडिंग" },
  { key: "training", label: "Training", hi: "प्रशिक्षण" },
  { key: "product_development", label: "Product development", hi: "उत्पाद विकास" },
];

// One vocabulary for the application form AND the Marketplace discovery filter.
export const PRODUCT_CATEGORIES = [
  { key: "handmade", label: "Handmade products", hi: "हस्तनिर्मित उत्पाद" },
  { key: "homemade_food", label: "Homemade food", hi: "घर का बना खाना" },
  { key: "fashion_accessories", label: "Fashion and accessories", hi: "फैशन और एक्सेसरीज़" },
  { key: "beauty_personal_care", label: "Beauty and personal care", hi: "ब्यूटी और पर्सनल केयर" },
  { key: "home_decor", label: "Home decor", hi: "होम डेकोर" },
  { key: "arts_crafts", label: "Arts and crafts", hi: "कला और शिल्प" },
  { key: "sustainable", label: "Sustainable products", hi: "सस्टेनेबल उत्पाद" },
  { key: "local_manufacturing", label: "Local manufacturing", hi: "स्थानीय निर्माण" },
  { key: "other", label: "Something else", hi: "कुछ और" },
];

export const CHALLENGES = [
  { key: "where_to_start", label: "I don't know where to start", hi: "समझ नहीं आता कहाँ से शुरू करूँ" },
  { key: "identity", label: "My business has no name or logo yet", hi: "व्यवसाय का नाम या लोगो नहीं है" },
  { key: "packaging", label: "My packaging does not look professional", hi: "पैकेजिंग अच्छी नहीं दिखती" },
  { key: "customers", label: "Finding customers", hi: "ग्राहक ढूँढना" },
  { key: "selling_online", label: "Selling online", hi: "ऑनलाइन बेचना" },
  { key: "money_resources", label: "Money, equipment or materials", hi: "पैसा, उपकरण या कच्चा माल" },
  { key: "export", label: "Selling outside my area or abroad", hi: "दूसरे शहर या विदेश में बेचना" },
  { key: "other", label: "Something else", hi: "कुछ और" },
];

export const BUDGET_RANGES = [
  { key: "not_sure", label: "Not sure yet", hi: "अभी पता नहीं" },
  { key: "under_10k", label: "Under ₹10,000", hi: "₹10,000 से कम" },
  { key: "10k_50k", label: "₹10,000 – ₹50,000", hi: "₹10,000 – ₹50,000" },
  { key: "50k_2l", label: "₹50,000 – ₹2 lakh", hi: "₹50,000 – ₹2 लाख" },
  { key: "above_2l", label: "Above ₹2 lakh", hi: "₹2 लाख से ज़्यादा" },
];

export const PARTNER_TYPES = [
  { key: "MENTOR", label: "Mentor" },
  { key: "MANUFACTURER", label: "Manufacturer" },
  { key: "DESIGNER", label: "Designer" },
  { key: "NGO", label: "NGO" },
  { key: "TRAINING_INSTITUTION", label: "Training institution" },
  { key: "CORPORATE_SPONSOR", label: "Corporate sponsor (CSR)" },
  { key: "RESOURCE_PROVIDER", label: "Resource provider" },
  { key: "EXPORT_PARTNER", label: "Export partner" },
  { key: "INDIVIDUAL_SPONSOR", label: "Individual sponsor" },
];

export const CONTRIBUTIONS = [
  { key: "mentoring", label: "Mentoring" },
  { key: "training", label: "Training" },
  { key: "design", label: "Design" },
  { key: "manufacturing", label: "Manufacturing" },
  { key: "equipment_materials", label: "Equipment or materials" },
  { key: "sponsorship", label: "Sponsoring a requirement" },
  { key: "market_access", label: "Market access" },
  { key: "export", label: "Export" },
  { key: "outreach", label: "Community outreach" },
];

export const STATUS_FLOW = ["SUBMITTED", "UNDER_REVIEW", "GUIDANCE_SCHEDULED", "SUPPORT_PLAN_CREATED", "ACTIVE_PARTICIPANT"];
const OPEN_STATUSES = [...STATUS_FLOW];
const WITHDRAWABLE = ["SUBMITTED", "UNDER_REVIEW", "GUIDANCE_SCHEDULED", "SUPPORT_PLAN_CREATED"];

// Admin transitions. Forward one step at a time, or to a terminal state.
const TRANSITIONS = {
  SUBMITTED: ["UNDER_REVIEW", "REJECTED"],
  UNDER_REVIEW: ["GUIDANCE_SCHEDULED", "REJECTED"],
  GUIDANCE_SCHEDULED: ["SUPPORT_PLAN_CREATED", "UNDER_REVIEW", "REJECTED"],
  SUPPORT_PLAN_CREATED: ["ACTIVE_PARTICIPANT", "GUIDANCE_SCHEDULED", "REJECTED"],
  ACTIVE_PARTICIPANT: ["COMPLETED"],
  COMPLETED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

const MAX_FILES = 4;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function program() {
  return {
    journeys: JOURNEYS, supportOptions: SUPPORT_OPTIONS, resourceNeeds: RESOURCE_NEEDS, productCategories: PRODUCT_CATEGORIES,
    challenges: CHALLENGES, budgetRanges: BUDGET_RANGES, partnerTypes: PARTNER_TYPES, contributions: CONTRIBUTIONS, statusFlow: STATUS_FLOW,
  };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const keysOf = (list) => list.map((x) => x.key);
const issue = (path, message) => Object.assign(new z.ZodError([{ code: "custom", path: [path], message }]), {});

/** Indian mobile: accept +91 / 0 prefixes, keep the 10 digits. */
export function normaliseMobile(raw) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : null;
}

const trimmed = (max) => z.string().trim().max(max);
const optionalText = (max) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

const applicationSchema = z.object({
  // Step 1 — about you
  fullName: trimmed(120).min(2, "Enter your full name"),
  mobile: z.string().min(10, "Enter a 10-digit mobile number"),
  email: z.string().trim().email("Enter a valid email address").optional().nullable().or(z.literal("")),
  cityOrVillage: trimmed(80).min(2, "Enter your city or village"),
  state: trimmed(60).min(1, "Choose your state"),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code"),
  preferredLanguage: z.enum(["hi", "en"]).default("hi"),
  // Step 2 — about your business
  journey: z.enum(keysOf(JOURNEYS)),
  businessName: optionalText(120),
  productCategory: z.enum(keysOf(PRODUCT_CATEGORIES), { message: "Choose what you make or sell" }),
  description: trimmed(1000).min(10, "Tell us a little about your idea or business"),
  supportNeeded: z.array(z.enum(keysOf(SUPPORT_OPTIONS))).min(1, "Choose at least one service").max(SUPPORT_OPTIONS.length),
  challenge: z.enum(keysOf(CHALLENGES), { message: "Choose your main challenge" }),
  budgetRange: z.enum(keysOf(BUDGET_RANGES)).optional().nullable(),
  resourceNeeds: z.array(z.enum(keysOf(RESOURCE_NEEDS))).max(RESOURCE_NEEDS.length).default([]),
  resourceDetails: optionalText(1000),
  // Optional and self-declared. womenLed feeds the Women Entrepreneur Program;
  // listingConsent is the applicant's permission to be listed on the Marketplace
  // later (staff still verify before anything is published).
  womenLed: z.boolean().default(false),
  listingConsent: z.boolean().default(false),
  consent: z.literal(true, { message: "Please agree so we can contact you about your application" }),
});

const partnerSchema = z.object({
  partnerType: z.enum(keysOf(PARTNER_TYPES)),
  organisationName: optionalText(160),
  contactName: trimmed(120).min(2, "Enter your name"),
  email: z.string().trim().email("Enter a valid email address"),
  phone: z.string().trim().max(20).optional().nullable().or(z.literal("")),
  city: optionalText(80),
  state: optionalText(60),
  message: trimmed(2000).min(10, "Tell us a little about how you would like to contribute"),
  contributions: z.array(z.enum(keysOf(CONTRIBUTIONS))).max(CONTRIBUTIONS.length).default([]),
  consent: z.literal(true, { message: "Please agree so we can contact you" }),
  // Honeypot: real forms never fill this. A bot that does is dropped silently.
  website: z.string().max(500).optional().nullable(),
});

const uploadSchema = z.object({
  fileName: z.string().min(1).max(200),
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
  dataBase64: z.string().min(1),
});

export function imageMagic(mime, buf) {
  const starts = (...b) => b.every((x, i) => buf[i] === x);
  if (mime === "image/jpeg") return starts(0xff, 0xd8, 0xff);
  if (mime === "image/png") return starts(0x89, 0x50, 0x4e, 0x47);
  if (mime === "image/webp") return starts(0x52, 0x49, 0x46, 0x46) && buf.length > 11 && buf.toString("ascii", 8, 12) === "WEBP";
  return false;
}

// ---------------------------------------------------------------------------
// Numbering — allocated inside the caller's transaction.
// ---------------------------------------------------------------------------

async function nextNumber(tx, model, field, prefix) {
  const head = `${prefix}-${new Date().getFullYear()}-`;
  const last = await tx[model].findFirst({ where: { [field]: { startsWith: head } }, orderBy: { [field]: "desc" }, select: { [field]: true } });
  const n = last ? Number(last[field].slice(head.length)) : 0;
  return `${head}${String(n + 1).padStart(6, "0")}`;
}

// ---------------------------------------------------------------------------
// Shapes — what leaves the server. Never the storage key.
// ---------------------------------------------------------------------------

const applicationInclude = {
  files: { select: { id: true, fileName: true, mimeType: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } },
  history: { select: { fromStatus: true, toStatus: true, note: true, createdAt: true }, orderBy: { createdAt: "asc" } },
  listing: { select: { slug: true, status: true } },
};

function shapeApplication(a, { admin = false } = {}) {
  const base = {
    id: a.id, applicationNumber: a.applicationNumber, status: a.status, journey: a.journey,
    fullName: a.fullName, mobile: a.mobile, email: a.email, cityOrVillage: a.cityOrVillage, state: a.state, pincode: a.pincode,
    preferredLanguage: a.preferredLanguage, hasExistingBusiness: a.hasExistingBusiness, businessName: a.businessName,
    productCategory: a.productCategory, description: a.description, supportNeeded: a.supportNeeded,
    challenge: a.challenges, budgetRange: a.budgetRange, resourceNeeds: a.resourceNeeds ?? [], resourceDetails: a.resourceDetails,
    interestedInStarterKit: a.interestedInStarterKit,
    womenLed: a.womenLed, listingConsent: Boolean(a.listingConsentAt), listingConsentAt: a.listingConsentAt,
    listing: a.listing ? { slug: a.listing.slug, status: a.listing.status } : null,
    rejectionReason: a.rejectionReason, decidedAt: a.decidedAt, closedAt: a.closedAt,
    createdAt: a.createdAt, updatedAt: a.updatedAt,
    files: a.files ?? [], history: a.history ?? [],
    canWithdraw: WITHDRAWABLE.includes(a.status),
    canAttachFiles: OPEN_STATUSES.includes(a.status) && a.status !== "ACTIVE_PARTICIPANT" && (a.files?.length ?? 0) < MAX_FILES,
  };
  if (admin) {
    base.userId = a.userId;
    base.coordinatorId = a.coordinatorId;
    base.coordinator = a.coordinator ? { id: a.coordinator.id, name: [a.coordinator.firstName, a.coordinator.lastName].filter(Boolean).join(" ") } : null;
    base.reviewNotes = a.reviewNotes;
    base.user = a.user ? { id: a.user.id, email: a.user.email, phone: a.user.phone } : undefined;
  }
  return base;
}

const STATUS_COPY = {
  UNDER_REVIEW: (a) => ({ title: "Your Zolo Marketplace application is under review", body: `${a.applicationNumber} — a coordinator is reading your application and will be in touch.` }),
  GUIDANCE_SCHEDULED: (a) => ({ title: "Business guidance scheduled", body: `${a.applicationNumber} — we will contact you on ${a.mobile} to arrange your guidance session.` }),
  SUPPORT_PLAN_CREATED: (a) => ({ title: "Your support plan is ready", body: `${a.applicationNumber} — your coordinator has prepared a support plan for your business.` }),
  ACTIVE_PARTICIPANT: (a) => ({ title: "Welcome to the Zolo Marketplace", body: `${a.applicationNumber} — you are now an active participant.` }),
  COMPLETED: (a) => ({ title: "Zolo Marketplace support completed", body: `${a.applicationNumber} — thank you for building your business with Zolo.` }),
  REJECTED: (a) => ({ title: "Zolo Marketplace application update", body: `${a.applicationNumber} — we are unable to take your application forward at this time.${a.rejectionReason ? ` ${a.rejectionReason}` : ""}` }),
};

// ---------------------------------------------------------------------------
// Owner
// ---------------------------------------------------------------------------

export async function createApplication(userId, body) {
  const v = applicationSchema.parse(body ?? {});
  const mobile = normaliseMobile(v.mobile);
  if (!mobile) throw issue("mobile", "Enter a valid 10-digit Indian mobile number");

  const open = await prisma.entrepreneurApplication.findFirst({ where: { userId, status: { in: OPEN_STATUSES } }, select: { id: true, applicationNumber: true } });
  if (open) throw conflict(`You already have an open application (${open.applicationNumber}). You can track it below.`, "HAS_OPEN_APPLICATION");

  const created = await prisma.$transaction(async (tx) => {
    const applicationNumber = await nextNumber(tx, "entrepreneurApplication", "applicationNumber", "Z4");
    const row = await tx.entrepreneurApplication.create({
      data: {
        applicationNumber, userId, journey: v.journey,
        fullName: v.fullName, mobile, email: v.email || null, cityOrVillage: v.cityOrVillage, state: v.state, pincode: v.pincode,
        preferredLanguage: v.preferredLanguage, hasExistingBusiness: v.journey === "BUSINESS", businessName: v.businessName,
        productCategory: v.productCategory, description: v.description, supportNeeded: [...new Set(v.supportNeeded)],
        challenges: v.challenge, budgetRange: v.budgetRange ?? null,
        resourceNeeds: [...new Set(v.resourceNeeds)], resourceDetails: v.resourceNeeds.length ? v.resourceDetails : null,
        interestedInStarterKit: v.supportNeeded.includes("starter_kit"),
        womenLed: v.womenLed, listingConsentAt: v.listingConsent ? new Date() : null,
      },
    });
    await tx.entrepreneurApplicationHistory.create({ data: { applicationId: row.id, fromStatus: null, toStatus: "SUBMITTED", changedById: userId, note: "Application submitted" } });
    await recordEvent({ eventType: "startup_hand.application.submitted", actorId: userId, entityType: "EntrepreneurApplication", entityId: row.id, metadata: { applicationNumber, journey: row.journey, state: row.state } }, tx);
    await notifyRoles(["admin", "operations_admin"], {
      type: "startup_hand.application.new", title: "New Zolo Marketplace application",
      body: `${applicationNumber} — ${row.fullName}, ${row.cityOrVillage}, ${row.state} (${JOURNEYS.find((j) => j.key === row.journey)?.label.toLowerCase() ?? row.journey}${row.resourceNeeds.length ? "; resource request" : ""}).`,
      entityType: "EntrepreneurApplication", entityId: row.id,
    }, tx);
    return row;
  });

  // Applicant confirmation — through the configured channels; never throws.
  await dispatch({
    event: "STARTUP_HAND_UPDATE", userId,
    title: "We received your Zolo Marketplace application",
    body: `Your application number is ${created.applicationNumber}. A coordinator will review it and contact you on ${created.mobile}.`,
    entityType: "EntrepreneurApplication", entityId: created.id,
  });
  return getMine(userId, created.id);
}

export async function listMine(userId) {
  const rows = await prisma.entrepreneurApplication.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20, include: applicationInclude });
  return { applications: rows.map((r) => shapeApplication(r)) };
}

export async function getMine(userId, id) {
  const a = await prisma.entrepreneurApplication.findFirst({ where: { id, userId }, include: applicationInclude });
  return a ? shapeApplication(a) : null;
}

export async function withdrawMine(userId, id) {
  const result = await prisma.$transaction(async (tx) => {
    const a = await tx.entrepreneurApplication.findFirst({ where: { id, userId } });
    if (!a) return null;
    if (!WITHDRAWABLE.includes(a.status)) throw conflict("This application can no longer be withdrawn", "INVALID_TRANSITION");
    await tx.entrepreneurApplication.update({ where: { id }, data: { status: "WITHDRAWN", closedAt: new Date() } });
    await tx.entrepreneurApplicationHistory.create({ data: { applicationId: id, fromStatus: a.status, toStatus: "WITHDRAWN", changedById: userId, note: "Withdrawn by applicant" } });
    await recordEvent({ eventType: "startup_hand.application.withdrawn", actorId: userId, entityType: "EntrepreneurApplication", entityId: id, metadata: { applicationNumber: a.applicationNumber } }, tx);
    return true;
  });
  return result ? getMine(userId, id) : null;
}

/**
 * The applicant grants or withdraws permission to be listed on the Marketplace.
 * Withdrawing hides a published listing immediately — consent is checked again
 * whenever staff try to publish.
 */
export async function setListingConsent(userId, id, body) {
  const consent = z.object({ consent: z.boolean() }).parse(body ?? {}).consent;
  const done = await prisma.$transaction(async (tx) => {
    const a = await tx.entrepreneurApplication.findFirst({ where: { id, userId }, include: { listing: { select: { id: true, status: true } } } });
    if (!a) return null;
    if (consent && ["REJECTED", "WITHDRAWN"].includes(a.status)) throw conflict("This application is closed", "NOT_EDITABLE");
    await tx.entrepreneurApplication.update({ where: { id }, data: { listingConsentAt: consent ? (a.listingConsentAt ?? new Date()) : null } });
    if (!consent && a.listing && a.listing.status === "PUBLISHED") {
      await tx.marketplaceBusiness.update({ where: { id: a.listing.id }, data: { status: "HIDDEN" } });
    }
    await recordEvent({ eventType: consent ? "marketplace.consent.granted" : "marketplace.consent.withdrawn", actorId: userId, entityType: "EntrepreneurApplication", entityId: id, metadata: { applicationNumber: a.applicationNumber, hidListing: !consent && a.listing?.status === "PUBLISHED" } }, tx);
    return true;
  });
  return done ? getMine(userId, id) : null;
}

export async function attachFile(userId, id, body) {
  const input = uploadSchema.parse(body ?? {});
  const a = await prisma.entrepreneurApplication.findFirst({ where: { id, userId }, select: { id: true, status: true } });
  if (!a) return null;
  if (!OPEN_STATUSES.includes(a.status) || a.status === "ACTIVE_PARTICIPANT") throw conflict("Photos can no longer be added to this application", "NOT_EDITABLE");
  if ((await prisma.entrepreneurApplicationFile.count({ where: { applicationId: id } })) >= MAX_FILES) throw badRequest(`At most ${MAX_FILES} photos per application`, "TOO_MANY_FILES");
  const buffer = Buffer.from(input.dataBase64, "base64");
  if (buffer.length === 0) throw badRequest("File is empty", "EMPTY_FILE");
  if (buffer.length > MAX_FILE_BYTES) throw badRequest("Photo is larger than 10 MB", "FILE_TOO_LARGE");
  if (!imageMagic(input.mime, buffer)) throw badRequest("File content does not match its declared type", "BAD_CONTENT");
  const storageKey = await putPrivate({ name: input.fileName, mime: input.mime, buffer });
  const f = await prisma.entrepreneurApplicationFile.create({ data: { applicationId: id, fileName: input.fileName, storageKey, mimeType: input.mime, size: buffer.length, uploadedById: userId } });
  return { id: f.id, fileName: f.fileName, mimeType: f.mimeType, size: f.size, createdAt: f.createdAt };
}

/** Photos are private: streamed to the owner or an admin, never a public URL. */
export async function readFile(reader, applicationId, fileId) {
  const file = await prisma.entrepreneurApplicationFile.findFirst({ where: { id: fileId, applicationId }, include: { application: { select: { userId: true } } } });
  if (!file) throw notFound("File not found");
  if (reader.kind === "buyer" && file.application.userId !== reader.userId) throw notFound("File not found");
  if (reader.kind !== "buyer" && reader.kind !== "admin") throw forbidden();
  const buffer = await readPrivate(file.storageKey);
  if (!buffer) throw notFound("File is missing from storage");
  return { buffer, fileName: file.fileName, mimeType: file.mimeType };
}

// ---------------------------------------------------------------------------
// Public — partner / mentor / sponsor enquiries
// ---------------------------------------------------------------------------

export async function createPartnerEnquiry(body, { userId = null } = {}) {
  const v = partnerSchema.parse(body ?? {});
  if (v.website) return { accepted: true }; // honeypot tripped: look successful, store nothing
  const phone = v.phone ? normaliseMobile(v.phone) : null;
  if (v.phone && !phone) throw issue("phone", "Enter a valid 10-digit Indian mobile number");

  const created = await prisma.$transaction(async (tx) => {
    const enquiryNumber = await nextNumber(tx, "partnerEnquiry", "enquiryNumber", "Z4P");
    const row = await tx.partnerEnquiry.create({
      data: {
        enquiryNumber, partnerType: v.partnerType, organisationName: v.organisationName, contactName: v.contactName,
        email: v.email.toLowerCase(), phone, city: v.city, state: v.state, message: v.message,
        contributions: [...new Set(v.contributions)], userId,
      },
    });
    await recordEvent({ eventType: "startup_hand.partner_enquiry.submitted", actorId: userId, entityType: "PartnerEnquiry", entityId: row.id, metadata: { enquiryNumber, partnerType: row.partnerType } }, tx);
    await notifyRoles(["admin", "operations_admin"], {
      type: "startup_hand.partner.new", title: "New Zolo Marketplace partner enquiry",
      body: `${enquiryNumber} — ${PARTNER_TYPES.find((p) => p.key === row.partnerType)?.label ?? row.partnerType}: ${row.organisationName || row.contactName}.`,
      entityType: "PartnerEnquiry", entityId: row.id,
    }, tx);
    return row;
  });
  return { accepted: true, id: created.id, enquiryNumber: created.enquiryNumber, partnerType: created.partnerType, createdAt: created.createdAt };
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

const adminInclude = { ...applicationInclude, coordinator: { select: { id: true, firstName: true, lastName: true } }, user: { select: { id: true, email: true, phone: true } } };

export async function adminList({ status, journey, q, take = 50, skip = 0 } = {}) {
  const where = {};
  if (status === "open") where.status = { in: OPEN_STATUSES };
  else if (status && status !== "all") where.status = status;
  if (journey) where.journey = journey;
  const term = String(q ?? "").trim();
  if (term) {
    where.OR = [
      { applicationNumber: { contains: term, mode: "insensitive" } },
      { fullName: { contains: term, mode: "insensitive" } },
      { cityOrVillage: { contains: term, mode: "insensitive" } },
      { state: { contains: term, mode: "insensitive" } },
      { mobile: { contains: term.replace(/\D/g, "") || "\u0000" } },
    ];
  }
  const [rows, total, byStatus] = await Promise.all([
    prisma.entrepreneurApplication.findMany({ where, orderBy: { createdAt: "desc" }, take: Math.min(Number(take) || 50, 200), skip: Number(skip) || 0, include: adminInclude }),
    prisma.entrepreneurApplication.count({ where }),
    prisma.entrepreneurApplication.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  return { applications: rows.map((r) => shapeApplication(r, { admin: true })), total, counts: Object.fromEntries(byStatus.map((b) => [b.status, b._count._all])) };
}

export async function adminGet(id) {
  const a = await prisma.entrepreneurApplication.findUnique({ where: { id }, include: adminInclude });
  if (!a) throw notFound("Application not found");
  return shapeApplication(a, { admin: true });
}

const transitionSchema = z.object({
  status: z.enum(Object.keys(TRANSITIONS)),
  note: optionalText(1000),
  rejectionReason: optionalText(500),
});

export async function adminTransition(adminId, id, body) {
  const v = transitionSchema.parse(body ?? {});
  await prisma.$transaction(async (tx) => {
    const a = await tx.entrepreneurApplication.findUnique({ where: { id } });
    if (!a) throw notFound("Application not found");
    if (!TRANSITIONS[a.status].includes(v.status)) throw conflict(`Cannot move an application from ${a.status} to ${v.status}`, "INVALID_TRANSITION");
    if (v.status === "REJECTED" && !v.rejectionReason) throw issue("rejectionReason", "Give the applicant a reason");
    const terminal = ["COMPLETED", "REJECTED"].includes(v.status);
    await tx.entrepreneurApplication.update({
      where: { id },
      data: {
        status: v.status,
        rejectionReason: v.status === "REJECTED" ? v.rejectionReason : a.rejectionReason,
        decidedAt: v.status === "ACTIVE_PARTICIPANT" || v.status === "REJECTED" ? new Date() : a.decidedAt,
        closedAt: terminal ? new Date() : null,
        reviewNotes: v.note ? [a.reviewNotes, `${new Date().toISOString().slice(0, 10)}: ${v.note}`].filter(Boolean).join("\n") : a.reviewNotes,
      },
    });
    await tx.entrepreneurApplicationHistory.create({ data: { applicationId: id, fromStatus: a.status, toStatus: v.status, changedById: adminId, note: v.note ?? v.rejectionReason ?? null } });
    await recordEvent({ eventType: "startup_hand.application.status", actorId: adminId, entityType: "EntrepreneurApplication", entityId: id, metadata: { applicationNumber: a.applicationNumber, from: a.status, to: v.status } }, tx);
  });
  const after = await adminGet(id);
  const copy = STATUS_COPY[after.status]?.(after);
  if (copy) await dispatch({ event: "STARTUP_HAND_UPDATE", userId: after.userId, ...copy, entityType: "EntrepreneurApplication", entityId: id });
  return after;
}

export async function adminAssignCoordinator(adminId, id, body) {
  const coordinatorId = body?.coordinatorId ? String(body.coordinatorId) : null;
  if (coordinatorId) {
    const c = await prisma.user.findFirst({ where: { id: coordinatorId, isActive: true, role: { in: ["admin", "operations_admin", "verification_admin", "finance_admin", "salesperson"] } }, select: { id: true } });
    if (!c) throw badRequest("Coordinator must be an active staff user", "BAD_COORDINATOR");
  }
  const a = await prisma.entrepreneurApplication.findUnique({ where: { id }, select: { id: true, applicationNumber: true } });
  if (!a) throw notFound("Application not found");
  await prisma.entrepreneurApplication.update({ where: { id }, data: { coordinatorId } });
  await recordEvent({ eventType: "startup_hand.application.coordinator", actorId: adminId, entityType: "EntrepreneurApplication", entityId: id, metadata: { applicationNumber: a.applicationNumber, coordinatorId } });
  return adminGet(id);
}

export async function adminListPartnerEnquiries({ status, partnerType, take = 50, skip = 0 } = {}) {
  const where = {};
  if (status && status !== "all") where.status = status;
  if (partnerType) where.partnerType = partnerType;
  const [rows, total] = await Promise.all([
    prisma.partnerEnquiry.findMany({ where, orderBy: { createdAt: "desc" }, take: Math.min(Number(take) || 50, 200), skip: Number(skip) || 0 }),
    prisma.partnerEnquiry.count({ where }),
  ]);
  return { enquiries: rows, total };
}

const enquiryStatusSchema = z.object({ status: z.enum(["NEW", "IN_CONVERSATION", "ACCEPTED", "DECLINED"]), note: optionalText(1000) });

export async function adminUpdatePartnerEnquiry(adminId, id, body) {
  const v = enquiryStatusSchema.parse(body ?? {});
  const e = await prisma.partnerEnquiry.findUnique({ where: { id } });
  if (!e) throw notFound("Enquiry not found");
  const updated = await prisma.partnerEnquiry.update({
    where: { id },
    data: { status: v.status, internalNotes: v.note ? [e.internalNotes, `${new Date().toISOString().slice(0, 10)}: ${v.note}`].filter(Boolean).join("\n") : e.internalNotes },
  });
  await recordEvent({ eventType: "startup_hand.partner_enquiry.status", actorId: adminId, entityType: "PartnerEnquiry", entityId: id, metadata: { enquiryNumber: e.enquiryNumber, from: e.status, to: v.status } });
  return updated;
}
