// Drafts for modules that do NOT exist in the code yet (audit 18 Dec 2026):
// branding/artwork, digital marketing, export, 3D packaging design, support
// tickets, and outbound marketing offers. They are validated and previewed but
// can never be activated until a real event exists — status DRAFT, event null.
// English only for now; Hindi is written when a module is built, so the copy
// matches what the module actually does. No links: those pages don't exist.

import { DRAFT, FOOTER, MARKETING_FOOTER, P, quickReply, staticLink } from "./shared.mjs";

const reference = (example, what) => ({ example, source: `future ${what} reference` });
const handoff = [quickReply("Talk to our team", "handoff")];

/** Builds an English-only draft for a module that has no backend yet. */
const draft = ({ module, key, header, body, params, why, buttons = handoff }) => ({
  key,
  module,
  name: `zolo_${key}`,
  category: "UTILITY",
  status: DRAFT,
  event: { key: null, where: why },
  params: { customer_name: P.customerName, ...params },
  languages: { en: { header, body, footer: FOOTER, buttons } },
});

const BRANDING = "No branding/artwork backend (admin Artwork page is a placeholder)";
const MARKETING_SVC = "Digital marketing (AdSens) exists only as database tables; no service or route uses them";
const EXPORT = "No export module exists";
const DESIGN = "No 3D packaging design module exists";
const SUPPORT = "No support-ticket module exists";

export default [
  draft({ module: "branding", key: "branding_request_received", why: BRANDING,
    header: "Branding request received",
    params: { request_number: reference("BRD-1001", "branding request") },
    body: "Hi {{customer_name}}, thank you for your branding request *{{request_number}}*.\n\nOur design team will review your requirements and get back to you with the next steps." }),
  draft({ module: "branding", key: "branding_quotation_ready", why: BRANDING,
    header: "Branding quotation ready",
    params: { request_number: reference("BRD-1001", "branding request"), quotation_total: { example: "₹15,000.00", source: "future branding quotation total" } },
    body: "Hi {{customer_name}}, the quotation for your branding request *{{request_number}}* is ready.\n\nQuoted amount: *{{quotation_total}}*\n\nReply to this message if you would like to discuss it with our team." }),
  draft({ module: "branding", key: "artwork_approval", why: BRANDING,
    header: "Artwork ready for approval",
    params: { request_number: reference("BRD-1001", "branding request") },
    body: "Hi {{customer_name}}, the artwork for your branding request *{{request_number}}* is ready for your review.\n\nPlease check it and let us know if you approve it or need changes." }),
  draft({ module: "branding", key: "branding_completed", why: BRANDING,
    header: "Branding completed",
    params: { request_number: reference("BRD-1001", "branding request") },
    body: "Hi {{customer_name}}, the branding work for request *{{request_number}}* is complete.\n\nThank you for working with Zolo Packaging. Reply here if you need anything else." }),

  draft({ module: "digital_marketing", key: "campaign_request_received", why: MARKETING_SVC,
    header: "Campaign request received",
    params: { request_number: reference("MKT-1001", "campaign request") },
    body: "Hi {{customer_name}}, thank you for your digital marketing request *{{request_number}}*.\n\nOur marketing team will review it and contact you to plan the campaign." }),
  draft({ module: "digital_marketing", key: "campaign_status", why: MARKETING_SVC,
    header: "Campaign update",
    params: { request_number: reference("MKT-1001", "campaign"), campaign_status: { example: "live", source: "future campaign status" } },
    body: "Hi {{customer_name}}, here is an update on your campaign *{{request_number}}*.\n\nCurrent status: *{{campaign_status}}*\n\nReply to this message if you have any questions." }),
  draft({ module: "digital_marketing", key: "campaign_report_ready", why: MARKETING_SVC,
    header: "Campaign report ready",
    params: { request_number: reference("MKT-1001", "campaign") },
    body: "Hi {{customer_name}}, the performance report for your campaign *{{request_number}}* is ready.\n\nOur team will share it with you and walk you through the results." }),

  draft({ module: "export", key: "export_enquiry_received", why: EXPORT,
    header: "Export enquiry received",
    params: { enquiry_number: reference("EXP-1001", "export enquiry") },
    body: "Hi {{customer_name}}, thank you for your export enquiry *{{enquiry_number}}*.\n\nOur export team will review your requirements and contact you with the next steps." }),
  draft({ module: "export", key: "export_documents_required", why: EXPORT,
    header: "Documents required",
    params: { enquiry_number: reference("EXP-1001", "export enquiry"), documents: { example: "IEC certificate, GST certificate", source: "future export checklist" } },
    body: "Hi {{customer_name}}, to continue with export enquiry *{{enquiry_number}}*, we need the following documents: {{documents}}.\n\nPlease share them by replying to this message." }),
  draft({ module: "export", key: "export_shipment_update", why: EXPORT,
    header: "Export shipment update",
    params: { enquiry_number: reference("EXP-1001", "export shipment"), shipment_status: { example: "cleared customs", source: "future export shipment status" } },
    body: "Hi {{customer_name}}, here is an update on export shipment *{{enquiry_number}}*.\n\nCurrent status: *{{shipment_status}}*\n\nWe will keep you informed as it progresses." }),

  draft({ module: "design_3d", key: "design_request_received", why: DESIGN,
    header: "Design request received",
    params: { request_number: reference("DSN-1001", "design request") },
    body: "Hi {{customer_name}}, thank you for your 3D packaging design request *{{request_number}}*.\n\nOur design team will review it and contact you about the details." }),
  draft({ module: "design_3d", key: "design_preview_ready", why: DESIGN,
    header: "Design preview ready",
    params: { request_number: reference("DSN-1001", "design request") },
    body: "Hi {{customer_name}}, the 3D preview for your design request *{{request_number}}* is ready.\n\nOur team will share it with you for review." }),
  draft({ module: "design_3d", key: "design_approval_required", why: DESIGN,
    header: "Design approval needed",
    params: { request_number: reference("DSN-1001", "design request") },
    body: "Hi {{customer_name}}, your packaging design *{{request_number}}* is waiting for your approval.\n\nPlease review it and let us know if you approve it or need changes." }),

  draft({ module: "support", key: "support_ticket_created", why: SUPPORT,
    header: "Support request received",
    params: { ticket_number: reference("SUP-1001", "support ticket") },
    body: "Hi {{customer_name}}, we have received your support request *{{ticket_number}}*.\n\nOur team will look into it and get back to you." }),
  draft({ module: "support", key: "support_ticket_resolved", why: SUPPORT,
    header: "Support request resolved",
    params: { ticket_number: reference("SUP-1001", "support ticket") },
    body: "Hi {{customer_name}}, your support request *{{ticket_number}}* has been marked as resolved.\n\nIf the issue is not fully solved, reply to this message and we will reopen it." }),

  {
    key: "packaging_offer",
    module: "marketing",
    name: "zolo_packaging_offer",
    category: "MARKETING",
    status: DRAFT,
    requiresMarketingConsent: true,
    event: { key: null, where: "PROMOTION event exists but is never fired, and consent has no timestamp/source yet" },
    params: {
      customer_name: P.customerName,
      coupon_code: { example: "PACK10", source: "Coupon.code (active, assigned or public)" },
      valid_until: { example: "31 Dec 2026", source: "Coupon end date (IST)" },
    },
    languages: {
      en: {
        header: "An offer on your next order",
        body: "Hi {{customer_name}}, here is an offer for your next packaging order with Zolo Packaging.\n\nUse code *{{coupon_code}}* at checkout before {{valid_until}} to use this offer.",
        footer: MARKETING_FOOTER,
        buttons: [staticLink("Shop now", "/")],
      },
    },
  },
];
