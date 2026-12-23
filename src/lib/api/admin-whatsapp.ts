// Typed client for Admin → WhatsApp notifications (/api/v1/admin/whatsapp/*).
// The delivery log itself comes from notificationSettingsApi.deliveries().
import { request } from "./client";

export type MetaStatus = "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED" | "NOT_SUBMITTED" | string;

export interface TemplatePreview { header: string | null; body: string; footer: string | null; buttons: string[] }

export interface TemplateVersion {
  language: "en" | "hi" | string;
  status: MetaStatus;
  rejectedReason: string | null;
  metaId: string | null;
  syncedAt: string | null;
  preview: TemplatePreview;
}

export interface TemplateState {
  key: string;
  name: string;
  module: string;
  moduleLabel: string;
  category: "UTILITY" | "MARKETING";
  /** READY = wired to a real business event; DRAFT = its module is not built yet. */
  status: "READY" | "DRAFT";
  event: { key: string | null; where: string };
  enabled: boolean;
  versions: TemplateVersion[];
  /** Deliveries in the usage window, by delivery status. */
  usage: Partial<Record<"PENDING" | "SENT" | "DELIVERED" | "READ" | "FAILED" | "SKIPPED", number>>;
}

export interface TemplateOverview { templates: TemplateState[]; usageWindowDays: number }

export interface ConsentSummary {
  customers: number;
  withPhone: number;
  optedOut: number;
  consentRecorded: number;
  marketingOptIn: number;
  bySource: Record<string, number>;
}

/** The parts of the assistant's settings this page shows (test mode gates notifications too). */
/** Which model server answers customers. Names and reachability only, never URLs or keys. */
export interface AssistantModelStatus {
  source: "graphforge" | "local"; provider: string; chatModel: string; embedModel: string; reachable: boolean;
  chatModelInstalled?: boolean; embedModelInstalled?: boolean; error?: string;
  vision: { source: "graphforge" | "local"; model: string };
}
export interface WhatsAppChannelStatus { testMode: boolean; testNumbers: string[]; providerConfigured: boolean; ai?: AssistantModelStatus }

export interface SalesLead {
  id: string; rfqNumber: string; status: string; title: string | null; kind: "quote" | "custom"; createdAt: string; customer: string;
  items: { productName: string; quantity: number; unit: string }[];
}
export interface SalesRecommendation {
  id: string; at: string; delivery: string; intent: string | null; requirement: string;
  customer: { name: string | null; phone: string; conversationId: string };
  products: { id: string; name: string; sku: string | null }[];
  lead: { id: string; rfqNumber: string; status: string } | null;
  order: string | null;
}
export interface SalesOverview {
  days: number;
  totals: { recommendations: number; quoteRequests: number; customLeads: number; ordersAfterRecommendation: number };
  catalogue: { native: "configured" | "not_connected"; mode: string; note: string };
  leads: SalesLead[];
  log: SalesRecommendation[];
}

export type ConversationMode = "BOT" | "HUMAN";

export const LEAD_STAGES = [
  "NEW_INQUIRY", "REQUIREMENT_IDENTIFIED", "QUALIFIED_LEAD", "PRODUCTS_RECOMMENDED", "QUOTATION_REQUESTED",
  "QUOTATION_SHARED", "NEGOTIATION", "ORDER_CONFIRMED", "FOLLOW_UP_REQUIRED", "CLOSED_LOST",
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const LEAD_STAGE_LABEL: Record<LeadStage, string> = {
  NEW_INQUIRY: "New inquiry", REQUIREMENT_IDENTIFIED: "Requirement identified", QUALIFIED_LEAD: "Qualified lead",
  PRODUCTS_RECOMMENDED: "Products recommended", QUOTATION_REQUESTED: "Quotation requested", QUOTATION_SHARED: "Quotation shared",
  NEGOTIATION: "Negotiation", ORDER_CONFIRMED: "Order confirmed", FOLLOW_UP_REQUIRED: "Follow-up required", CLOSED_LOST: "Closed lost",
};

export const TICKET_CATEGORIES = ["ORDER_STATUS", "DELIVERY", "WRONG_ITEM", "DAMAGED", "BILLING", "PRODUCT_COMPLAINT", "CANCELLATION", "REFUND", "PAYMENT_DISPUTE", "OTHER"] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export type TicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";
export interface SupportTicket {
  id: string; ticketNumber: string; conversationId: string | null; userId: string | null; orderId: string | null;
  category: TicketCategory; status: TicketStatus; priority: "normal" | "high"; summary: string; source: string;
  assignedToId: string | null; resolution: string | null; resolvedAt: string | null; createdAt: string; updatedAt: string;
  conversation?: { id: string; contactName: string | null; phone: string } | null;
}
export interface TicketList { rows: SupportTicket[]; total: number; open: number }

/** What the customer told the assistant (each value checked against their own words). */
export type CustomerProfile = Partial<Record<"name" | "business" | "customerType" | "product" | "size" | "quantity" | "material" | "printing" | "budget" | "city" | "pincode" | "timeline", string>>;

export interface ConversationMessage {
  id: string; direction: "INBOUND" | "OUTBOUND"; sender: "CUSTOMER" | "BOT" | "AGENT" | string;
  type: string; body: string | null; status: string; error: string | null; createdAt: string;
  /** Assistant replies only: a staff correction of this reply, if any. */
  correction?: { id: string; approved: boolean } | null;
}

export interface ConversationRow {
  id: string; phone: string; contactName: string | null; mode: ConversationMode; updatedAt: string;
  lastInboundAt: string | null;
  user: { id: string; firstName: string | null; lastName: string | null; email: string | null } | null;
  lastMessage: Omit<ConversationMessage, "id" | "error"> | null;
  /** When an untouched HUMAN chat returns to the assistant; null in BOT mode. */
  handbackAt: string | null;
  leadStage: LeadStage;
  followUpAt: string | null;
  profile: CustomerProfile | null;
}

export interface ConversationList { rows: ConversationRow[]; total: number; handbackHours: number }

export interface ConversationDetail extends Omit<ConversationRow, "lastMessage"> {
  messages: ConversationMessage[];
  /** Free-form staff replies are allowed only within 24 h of the customer's last message. */
  windowOpen: boolean;
  tickets: SupportTicket[];
}

export interface EscalationRules { categories: TicketCategory[]; keywords: string[]; discountRequests: boolean }
export interface AgentVersion { id: string; version: number; instructions: string | null; salesPolicy: string | null; escalation: EscalationRules; note: string | null; createdById: string | null; createdAt: string }
export interface AgentConfig {
  active: { instructions: string | null; salesPolicy: string | null; escalation: EscalationRules; version: number | null };
  versions: AgentVersion[];
  defaults: { escalation: EscalationRules };
  ticketCategories: TicketCategory[];
}
export interface PublishAgentVersion { instructions?: string | null; salesPolicy?: string | null; escalation?: EscalationRules; note?: string | null }

export type KnowledgeKind = "FACT" | "FAQ" | "EXAMPLE";
export interface KnowledgeEntry {
  id: string; title: string; kind: KnowledgeKind; question: string | null; content: string; active: boolean;
  sourceMessageId: string | null; approvedById: string | null; approvedAt: string | null; createdAt: string; updatedAt: string;
}

export interface AgentMetrics {
  days: number;
  replies: { count: number; p50Ms: number | null; p90Ms: number | null; avgMs: number | null; guardReplaced: number; rewritten: number; aiUnavailable: number };
  conversations: { active: number; waitingForPerson: number; followUpsDue: number; handoffs: number };
  funnel: Record<LeadStage, number>;
  conversion: { leads: number; won: number; rate: number | null };
  tickets: { open: number; byCategory: Partial<Record<TicketCategory, number>>; resolved: number };
  corrections: { pending: number; approved: number };
  /** Not collected yet — never estimated. */
  satisfaction: null;
}

export const adminWhatsAppApi = {
  conversations: (params: { mode?: ConversationMode; stage?: LeadStage; search?: string } = {}) => {
    const q = new URLSearchParams({ take: "50", ...(params.mode ? { mode: params.mode } : {}), ...(params.stage ? { stage: params.stage } : {}), ...(params.search ? { search: params.search } : {}) });
    return request<ConversationList>(`/admin/whatsapp/conversations?${q}`);
  },
  conversation: (id: string) => request<ConversationDetail>(`/admin/whatsapp/conversations/${encodeURIComponent(id)}`),
  setMode: (id: string, mode: ConversationMode) =>
    request<{ id: string; mode: ConversationMode }>(`/admin/whatsapp/conversations/${encodeURIComponent(id)}`, { method: "PATCH", body: { mode } }),
  reply: (id: string, body: string) =>
    request<{ status: string }>(`/admin/whatsapp/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body: { body } }),
  status: () => request<WhatsAppChannelStatus>("/admin/whatsapp/settings"),
  templates: () => request<TemplateOverview>("/admin/whatsapp/templates"),
  /** Reads current approval status from Kapso/Meta; submits nothing. */
  sync: () => request<TemplateOverview & { versions: number }>("/admin/whatsapp/templates/sync", { method: "POST" }),
  setEnabled: (name: string, enabled: boolean) =>
    request<{ name: string; enabled: boolean }>(`/admin/whatsapp/templates/${encodeURIComponent(name)}`, { method: "PATCH", body: { enabled } }),
  retry: (deliveryId: string) =>
    request<{ id: string; status: string }>(`/admin/whatsapp/deliveries/${encodeURIComponent(deliveryId)}/retry`, { method: "POST" }),
  consent: () => request<ConsentSummary>("/admin/whatsapp/consent"),
  sales: () => request<SalesOverview>("/admin/whatsapp/sales"),

  // ---- AI agent ----
  setLead: (id: string, body: { stage?: LeadStage; followUpAt?: string | null }) =>
    request<ConversationRow>(`/admin/whatsapp/conversations/${encodeURIComponent(id)}/lead`, { method: "PATCH", body }),
  clearMemory: (id: string) => request<{ cleared: boolean }>(`/admin/whatsapp/conversations/${encodeURIComponent(id)}/profile`, { method: "DELETE" }),
  agent: () => request<AgentConfig>("/admin/whatsapp/agent"),
  publishAgent: (body: PublishAgentVersion) => request<AgentConfig>("/admin/whatsapp/agent/versions", { method: "POST", body }),
  activateAgent: (version: number) => request<AgentConfig>(`/admin/whatsapp/agent/versions/${version}/activate`, { method: "POST" }),
  metrics: (days = 30) => request<AgentMetrics>(`/admin/whatsapp/agent/metrics?days=${days}`),
  knowledge: (kind?: KnowledgeKind) => request<KnowledgeEntry[]>(`/admin/whatsapp/knowledge${kind ? `?kind=${kind}` : ""}`),
  createKnowledge: (body: { title: string; kind: "FACT" | "FAQ"; question?: string | null; content: string; active?: boolean }) =>
    request<KnowledgeEntry>("/admin/whatsapp/knowledge", { method: "POST", body }),
  updateKnowledge: (id: string, body: Partial<{ title: string; question: string | null; content: string; active: boolean }>) =>
    request<KnowledgeEntry>(`/admin/whatsapp/knowledge/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  /** Rejects an unapproved correction; other entries are turned off instead. */
  deleteKnowledge: (id: string) => request<{ deleted: boolean }>(`/admin/whatsapp/knowledge/${encodeURIComponent(id)}`, { method: "DELETE" }),
  correct: (messageId: string, answer: string) =>
    request<KnowledgeEntry>(`/admin/whatsapp/messages/${encodeURIComponent(messageId)}/correction`, { method: "POST", body: { answer } }),
  tickets: (params: { status?: TicketStatus; category?: TicketCategory } = {}) => {
    const q = new URLSearchParams({ ...(params.status ? { status: params.status } : {}), ...(params.category ? { category: params.category } : {}) });
    return request<TicketList>(`/admin/whatsapp/tickets?${q}`);
  },
  updateTicket: (id: string, body: { status?: TicketStatus; priority?: "normal" | "high"; resolution?: string | null }) =>
    request<SupportTicket>(`/admin/whatsapp/tickets/${encodeURIComponent(id)}`, { method: "PATCH", body }),
};
