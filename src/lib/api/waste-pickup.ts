// Typed client for WhatsApp waste pickups: admin configuration (service areas,
// slot windows, collectors, auto-assignment), the WhatsApp estimates list, and
// the collector app.
//
// Every weight, credit and rupee figure shown comes back from the API. The
// collector sends only what they measured (weight, code, photos); the server
// calculates credits and money from the admin's recycling rule.
import { request, requestBlob } from "./client";
import type { WasteObservations } from "./recycling";

// ---------- admin configuration ----------
export interface PickupSettings { autoAssign: boolean; offerMinutes: number; quoteValidityHours: number; slotDaysAhead: number; updatedAt: string }
export interface ServiceArea { id: string; name: string; centreLat: number; centreLng: number; radiusKm: number; isActive: boolean }
export interface SlotWindow { id: string; label: string; startMinute: number; endMinute: number; capacity: number; weekdays: number[]; isActive: boolean }
export interface OpenSlot { id: string; date: string; windowId: string; label: string; startsAt: string; endsAt: string; remaining: number }

export const VEHICLES = ["bicycle", "two_wheeler", "three_wheeler", "mini_truck", "truck"] as const;
export type Vehicle = (typeof VEHICLES)[number];
export const VEHICLE_LABEL: Record<Vehicle, string> = {
  bicycle: "Bicycle", two_wheeler: "Two-wheeler", three_wheeler: "Three-wheeler", mini_truck: "Mini truck", truck: "Truck",
};

export interface Collector {
  id: string; userId: string; name: string; phone: string | null; whatsappNumber: string; vehicleType: Vehicle; capacityKg: number;
  baseLat: number; baseLng: number; serviceRadiusKm: number; isAvailable: boolean; isActive: boolean; openAssignments?: number;
}
export interface CollectorCandidate extends Collector { distanceKm: number; eligible: boolean; reason: string | null }
/** Result of the WhatsApp message to the collector: SENT, or SKIPPED/FAILED with the reason (e.g. outside the 24-hour window). */
export interface PickupNotice { status: string; error: string | null }
export interface CollectorInput {
  vehicleType: Vehicle; capacityKg: number; baseLat: number; baseLng: number; serviceRadiusKm: number; isAvailable?: boolean; isActive?: boolean;
}

export type WasteQuoteStatus =
  | "ANALYSING" | "NEEDS_INFO" | "QUOTED" | "AWAITING_LOCATION" | "AWAITING_ADDRESS" | "AWAITING_SLOT"
  | "SCHEDULED" | "REJECTED" | "NOT_SERVICEABLE" | "CANCELLED" | "EXPIRED";
export const WASTE_QUOTE_STATUS_LABEL: Record<WasteQuoteStatus, string> = {
  ANALYSING: "Checking photo", NEEDS_INFO: "Needs more info", QUOTED: "Quoted", AWAITING_LOCATION: "Awaiting location",
  AWAITING_ADDRESS: "Awaiting address", AWAITING_SLOT: "Choosing slot", SCHEDULED: "Scheduled", REJECTED: "Rejected",
  NOT_SERVICEABLE: "Not serviceable", CANCELLED: "Cancelled", EXPIRED: "Expired",
};
export interface WasteQuote {
  id: string; quoteNumber: string; status: WasteQuoteStatus; phone: string; material: string | null;
  estimatedMinGrams: number | null; estimatedMaxGrams: number | null; payoutMinMinor: number | null; payoutMaxMinor: number | null;
  creditsMin: number | null; creditsMax: number | null; analysisMs: number | null; analysisModel: string | null; closedReason: string | null;
  conversationId: string; recyclingRequestId: string | null; createdAt: string;
  analysis: WasteObservations | null; limitations: string[]; photos: { index: number }[];
}

const BASE = "/admin/recycling";
export const adminPickupApi = {
  settings: () => request<PickupSettings>(`${BASE}/pickup-settings`),
  saveSettings: (body: Partial<Omit<PickupSettings, "updatedAt">>) => request<PickupSettings>(`${BASE}/pickup-settings`, { method: "PUT", body }),

  areas: () => request<{ areas: ServiceArea[] }>(`${BASE}/service-areas`),
  createArea: (body: Omit<ServiceArea, "id">) => request<ServiceArea>(`${BASE}/service-areas`, { method: "POST", body }),
  updateArea: (id: string, body: Omit<ServiceArea, "id">) => request<ServiceArea>(`${BASE}/service-areas/${id}`, { method: "PATCH", body }),

  windows: () => request<{ windows: SlotWindow[] }>(`${BASE}/slot-windows`),
  createWindow: (body: Omit<SlotWindow, "id">) => request<SlotWindow>(`${BASE}/slot-windows`, { method: "POST", body }),
  updateWindow: (id: string, body: Omit<SlotWindow, "id">) => request<SlotWindow>(`${BASE}/slot-windows/${id}`, { method: "PATCH", body }),
  openSlots: () => request<{ slots: OpenSlot[] }>(`${BASE}/slots`),

  collectors: () => request<{ collectors: Collector[] }>(`${BASE}/collectors`),
  createCollector: (body: CollectorInput & { name: string; phone: string; email?: string; password: string }) =>
    request<Collector>(`${BASE}/collectors`, { method: "POST", body }),
  updateCollector: (id: string, body: Partial<CollectorInput>) => request<Collector>(`${BASE}/collectors/${id}`, { method: "PATCH", body }),

  /** Every active collector with why they can or cannot take this pickup. */
  candidates: (requestId: string) => request<{ collectors: CollectorCandidate[] }>(`${BASE}/requests/${requestId}/collectors`),
  assign: (requestId: string, collectorId: string) => request<{ notified: PickupNotice }>(`${BASE}/requests/${requestId}/assign`, { method: "POST", body: { collectorId } }),
  autoAssign: (requestId: string) => request<{ assigned?: boolean; skipped?: boolean; notified?: PickupNotice }>(`${BASE}/requests/${requestId}/auto-assign`, { method: "POST" }),

  quotes: (status?: WasteQuoteStatus | "all") => request<{ quotes: WasteQuote[] }>(`${BASE}/quotes${status && status !== "all" ? `?status=${status}` : ""}`),
  quotePhoto: (quoteId: string, index: number) => requestBlob(`${BASE}/quotes/${quoteId}/photos/${index}`),
};

// ---------- collector app ----------
export interface CollectorPickup {
  assignmentId: string; status: "OFFERED" | "ACCEPTED" | "COMPLETED"; expiresAt: string; distanceKm: number | null;
  requestNumber: string; requestStatus: string; material: string; unit: string;
  estimatedMinGrams: number | null; estimatedMaxGrams: number | null; slot: string; scheduledFor: string | null;
  /** Released by the server only after the collector accepts. */
  customer: { name: string | null; phone: string | null; address: string | null; landmark: string | null; latitude: number | null; longitude: number | null } | null;
  verifiedQuantity: number | null; calculatedCredits: number | null; payoutAmountMinor: number | null;
}
export interface CollectorHome { collector: { name: string; isAvailable: boolean; vehicleType: Vehicle; capacityKg: number }; pickups: CollectorPickup[] }
export interface CompletePickupInput {
  verifiedQuantity: number; pickupCode: string; condition?: "clean" | "mixed" | "contaminated" | "damaged"; notes?: string;
  proofs: { fileName: string; mime: string; dataBase64: string }[];
}

export const collectorApi = {
  home: () => request<CollectorHome>("/collector/pickups"),
  pickup: (assignmentId: string) => request<CollectorPickup>(`/collector/pickups/${assignmentId}`),
  accept: (assignmentId: string) => request<CollectorPickup>(`/collector/pickups/${assignmentId}/accept`, { method: "POST" }),
  decline: (assignmentId: string) => request<CollectorPickup>(`/collector/pickups/${assignmentId}/decline`, { method: "POST" }),
  complete: (assignmentId: string, body: CompletePickupInput) => request<CollectorPickup>(`/collector/pickups/${assignmentId}/complete`, { method: "POST", body }),
  setAvailability: (isAvailable: boolean) => request<{ isAvailable: boolean }>("/collector/availability", { method: "PUT", body: { isAvailable } }),
};

/** "4.9–7.6 kg" from grams; one decimal is honest for a photo estimate. */
export const kgRange = (minG: number | null, maxG: number | null) =>
  minG == null || maxG == null ? "—" : `${(minG / 1000).toFixed(1)}–${(maxG / 1000).toFixed(1)} kg`;

/** "10:00" from minutes after midnight. */
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
