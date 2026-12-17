// Zolo Marketplace API client (applications use the unchanged /startup-hand API path). Ownership and identity are decided by
// the server from the session token; nothing here sends a user id.
import { request } from "./client";

export type Journey = "IDEA" | "BUSINESS" | "SUPPORT";
export type ApplicationStatus =
  | "SUBMITTED" | "UNDER_REVIEW" | "GUIDANCE_SCHEDULED" | "SUPPORT_PLAN_CREATED"
  | "ACTIVE_PARTICIPANT" | "COMPLETED" | "REJECTED" | "WITHDRAWN";
export type PartnerType =
  | "MENTOR" | "MANUFACTURER" | "DESIGNER" | "NGO" | "TRAINING_INSTITUTION"
  | "CORPORATE_SPONSOR" | "RESOURCE_PROVIDER" | "EXPORT_PARTNER" | "INDIVIDUAL_SPONSOR";

export interface ProgramOption { key: string; label: string; hi?: string; hint?: string; hintHi?: string }
export interface Program {
  journeys: (ProgramOption & { key: Journey })[];
  supportOptions: ProgramOption[];
  resourceNeeds: ProgramOption[];
  productCategories: ProgramOption[];
  challenges: ProgramOption[];
  budgetRanges: ProgramOption[];
  partnerTypes: (ProgramOption & { key: PartnerType })[];
  contributions: ProgramOption[];
  statusFlow: ApplicationStatus[];
}

export interface ApplicationInput {
  // Step 1 — about you
  fullName: string;
  mobile: string;
  email: string;
  cityOrVillage: string;
  state: string;
  pincode: string;
  preferredLanguage: "hi" | "en";
  // Step 2 — about your business
  journey: Journey;
  businessName: string;
  productCategory: string;
  description: string;
  supportNeeded: string[];
  challenge: string;
  budgetRange: string;
  resourceNeeds: string[];
  resourceDetails: string;
  /** Optional, self-declared — Women Entrepreneur Program and the "women-led" filter. */
  womenLed: boolean;
  /** Optional permission to be listed on the Marketplace once staff verify the business. */
  listingConsent: boolean;
  consent: boolean;
}

export interface ApplicationFileMeta { id: string; fileName: string; mimeType: string; size: number; createdAt: string }
export interface ApplicationHistory { fromStatus: ApplicationStatus | null; toStatus: ApplicationStatus; note: string | null; createdAt: string }

export interface Application {
  id: string;
  applicationNumber: string;
  status: ApplicationStatus;
  journey: Journey;
  fullName: string;
  mobile: string;
  email: string | null;
  cityOrVillage: string;
  state: string;
  pincode: string;
  preferredLanguage: "hi" | "en";
  hasExistingBusiness: boolean;
  businessName: string | null;
  productCategory: string;
  description: string | null;
  supportNeeded: string[];
  challenge: string | null;
  budgetRange: string | null;
  resourceNeeds: string[];
  resourceDetails: string | null;
  interestedInStarterKit: boolean;
  womenLed: boolean;
  listingConsent: boolean;
  listing: { slug: string; status: "DRAFT" | "PUBLISHED" | "HIDDEN" } | null;
  rejectionReason: string | null;
  decidedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  files: ApplicationFileMeta[];
  history: ApplicationHistory[];
  canWithdraw: boolean;
  canAttachFiles: boolean;
}

export interface PartnerEnquiryInput {
  partnerType: PartnerType;
  organisationName: string;
  contactName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  message: string;
  contributions: string[];
  consent: boolean;
  /** Honeypot — stays empty. */
  website: string;
}

export const STATUS_LABEL: Record<ApplicationStatus, { en: string; hi: string }> = {
  SUBMITTED: { en: "Submitted", hi: "जमा किया गया" },
  UNDER_REVIEW: { en: "Under review", hi: "समीक्षा में" },
  GUIDANCE_SCHEDULED: { en: "Guidance scheduled", hi: "मार्गदर्शन तय" },
  SUPPORT_PLAN_CREATED: { en: "Support plan created", hi: "सहायता योजना बनी" },
  ACTIVE_PARTICIPANT: { en: "Active participant", hi: "सक्रिय प्रतिभागी" },
  COMPLETED: { en: "Completed", hi: "पूरा हुआ" },
  REJECTED: { en: "Not taken forward", hi: "आगे नहीं बढ़ाया गया" },
  WITHDRAWN: { en: "Withdrawn", hi: "वापस लिया गया" },
};

export const STATUS_FLOW: ApplicationStatus[] = ["SUBMITTED", "UNDER_REVIEW", "GUIDANCE_SCHEDULED", "SUPPORT_PLAN_CREATED", "ACTIVE_PARTICIPANT"];

const base = "/startup-hand";
export const applicationsApi = {
  program: () => request<Program>(`${base}/program`, { auth: false }),
  listMine: () => request<{ applications: Application[] }>(`${base}/applications`),
  getMine: (id: string) => request<Application>(`${base}/applications/${encodeURIComponent(id)}`),
  create: (body: ApplicationInput) => request<Application>(`${base}/applications`, { method: "POST", body }),
  withdraw: (id: string) => request<Application>(`${base}/applications/${encodeURIComponent(id)}/withdraw`, { method: "POST" }),
  attachFile: (id: string, file: { fileName: string; mime: string; dataBase64: string }) =>
    request<ApplicationFileMeta>(`${base}/applications/${encodeURIComponent(id)}/files`, { method: "POST", body: file }),
  setListingConsent: (id: string, consent: boolean) =>
    request<Application>(`${base}/applications/${encodeURIComponent(id)}/listing-consent`, { method: "POST", body: { consent } }),
  partnerEnquiry: (body: PartnerEnquiryInput) =>
    request<{ accepted: true; enquiryNumber?: string }>(`${base}/partner-enquiries`, { method: "POST", body }),
};

// ---------------------------------------------------------------------------
// Business directory — public, published listings only.
// ---------------------------------------------------------------------------

export interface BusinessCard {
  slug: string;
  name: string;
  category: string;
  city: string;
  state: string;
  description: string | null;
  womenLed: boolean;
  verified: boolean;
  coverImageUrl: string | null;
  productCount: number;
}
export interface BusinessProduct { id: string; name: string; description: string | null; priceMinor: number | null; imageUrl: string }
export interface BusinessPage extends BusinessCard { products: BusinessProduct[]; listedSince: string | null }
export interface BusinessList {
  businesses: BusinessCard[];
  total: number;
  page: number;
  pageSize: number;
  facets: { categories: { key: string; count: number }[]; states: { state: string; count: number }[] };
}
export interface BusinessFilters { q?: string; category?: string; state?: string; verified?: boolean; womenLed?: boolean; page?: number }
export interface MarketplaceStats { registeredBusinesses: number; womenLed: number; productsListed: number; businessesSupported: number; asOf: string }

export const directoryApi = {
  list: (f: BusinessFilters = {}) => {
    const q = new URLSearchParams();
    if (f.q?.trim()) q.set("q", f.q.trim());
    if (f.category) q.set("category", f.category);
    if (f.state) q.set("state", f.state);
    if (f.verified) q.set("verified", "1");
    if (f.womenLed) q.set("womenLed", "1");
    if (f.page && f.page > 1) q.set("page", String(f.page));
    const qs = q.toString();
    return request<BusinessList>(`/marketplace/businesses${qs ? `?${qs}` : ""}`, { auth: false });
  },
  get: (slug: string) => request<BusinessPage>(`/marketplace/businesses/${encodeURIComponent(slug)}`, { auth: false }),
  stats: () => request<MarketplaceStats>("/marketplace/stats", { auth: false }),
};

// --- Admin: Marketplace listings (staff create them from consenting applications) ---
export type ListingStatus = "DRAFT" | "PUBLISHED" | "HIDDEN";
export interface AdminListingProduct extends BusinessProduct { isActive: boolean; sortOrder: number }
export interface AdminListing {
  id: string; slug: string; name: string; category: string; city: string; state: string; description: string | null;
  womenLed: boolean; status: ListingStatus; verified: boolean; verifiedAt: string | null; publishedAt: string | null;
  createdAt: string; updatedAt: string; consent: boolean;
  application: { id: string; applicationNumber: string; status: string; applicantName: string } | null;
  products: AdminListingProduct[];
}
export interface EligibleApplication {
  id: string; applicationNumber: string; status: string; fullName: string; businessName: string | null;
  productCategory: string | null; cityOrVillage: string; state: string; womenLed: boolean; createdAt: string;
}
export interface ListingDetailsInput { name?: string; category?: string; city?: string; state?: string; description?: string | null }
export interface NewListingProduct { name: string; description?: string | null; priceMinor?: number | null; fileName: string; mime: string; dataBase64: string }

const adminBase = "/admin/marketplace";
export const adminListingsApi = {
  list: (status?: string) =>
    request<{ businesses: AdminListing[]; eligibleApplications: EligibleApplication[] }>(`${adminBase}/businesses${status && status !== "all" ? `?status=${status}` : ""}`),
  create: (applicationId: string, details: ListingDetailsInput = {}) =>
    request<AdminListing>(`${adminBase}/businesses`, { method: "POST", body: { applicationId, ...details } }),
  update: (id: string, details: ListingDetailsInput) =>
    request<AdminListing>(`${adminBase}/businesses/${encodeURIComponent(id)}`, { method: "PATCH", body: details }),
  verify: (id: string, verified: boolean) =>
    request<AdminListing>(`${adminBase}/businesses/${encodeURIComponent(id)}/verify`, { method: "POST", body: { verified } }),
  setStatus: (id: string, status: ListingStatus) =>
    request<AdminListing>(`${adminBase}/businesses/${encodeURIComponent(id)}/status`, { method: "POST", body: { status } }),
  addProduct: (id: string, body: NewListingProduct) =>
    request<AdminListing>(`${adminBase}/businesses/${encodeURIComponent(id)}/products`, { method: "POST", body }),
  updateProduct: (productId: string, body: { name?: string; description?: string | null; priceMinor?: number | null; isActive?: boolean }) =>
    request<AdminListing>(`${adminBase}/products/${encodeURIComponent(productId)}`, { method: "PATCH", body }),
  deleteProduct: (productId: string) =>
    request<AdminListing>(`${adminBase}/products/${encodeURIComponent(productId)}`, { method: "DELETE" }),
};
