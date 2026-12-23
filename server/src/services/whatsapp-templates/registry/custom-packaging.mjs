// Custom packaging = the RFQ / quotation flow (services/rfq.mjs,
// services/marketplace.mjs). Samples and production tracking do not exist in
// code yet, so those two stay drafts with no trigger and no link.

import { DRAFT, FOOTER, P, READY, quickReply, staticLink } from "./shared.mjs";

const MODULE = "custom_packaging";
const rfqNumber = { example: "RFQ-1042", source: "Rfq.rfqNumber" };

export default [
  {
    key: "enquiry_received",
    module: MODULE,
    name: "zolo_enquiry_received",
    category: "UTILITY",
    status: READY,
    event: { key: "RFQ_SUBMITTED", where: "services/rfq.mjs createRfq / submitMyRfq (no WhatsApp to the customer today)" },
    params: { customer_name: P.customerName, rfq_number: rfqNumber },
    languages: {
      en: {
        header: "Enquiry received",
        body: "Hi {{customer_name}}, thank you for your custom packaging enquiry.\n\nReference: *{{rfq_number}}*\n\nOur packaging team is reviewing your requirements and will share a quotation with you. You can follow it from your account.",
        footer: FOOTER,
        buttons: [staticLink("View quotations", "/account/quotations")],
      },
      hi: {
        header: "आपकी enquiry मिल गई",
        body: "नमस्ते {{customer_name}}, कस्टम पैकेजिंग enquiry भेजने के लिए धन्यवाद।\n\nरेफरेंस: *{{rfq_number}}*\n\nहमारी पैकेजिंग टीम आपकी ज़रूरतें देख रही है और आपको quotation भेजेगी। आप इसे अपने अकाउंट में देख सकते हैं।",
        footer: FOOTER,
        buttons: [staticLink("Quotation देखें", "/account/quotations")],
      },
    },
  },
  {
    key: "quotation_ready",
    module: MODULE,
    name: "zolo_quotation_ready",
    category: "UTILITY",
    status: READY,
    event: { key: "QUOTATION_CREATED", where: "rfq.mjs adminCreateQuotation · marketplace.mjs sellerSubmitQuote (also QUOTATION_UPDATED)" },
    params: {
      customer_name: P.customerName,
      quotation_number: { example: "QT-1018", source: "Quotation.quotationNumber" },
      rfq_number: rfqNumber,
      quotation_total: { example: "₹48,000.00", source: "Quotation.grandTotalMinor, formatted as rupees" },
    },
    languages: {
      en: {
        header: "Your quotation is ready",
        body: "Hi {{customer_name}}, your quotation *{{quotation_number}}* for enquiry {{rfq_number}} is ready.\n\nQuoted amount: *{{quotation_total}}*\n\nPlease review it in your account. You can accept it there or ask our team for changes.",
        footer: FOOTER,
        buttons: [quickReply("Talk to our team", "handoff"), staticLink("View quotation", "/account/quotations")],
      },
      hi: {
        header: "आपका quotation तैयार है",
        body: "नमस्ते {{customer_name}}, enquiry {{rfq_number}} के लिए आपका quotation *{{quotation_number}}* तैयार है।\n\nकोट की गई राशि: *{{quotation_total}}*\n\nकृपया इसे अपने अकाउंट में देखें। आप वहीं इसे accept कर सकते हैं या हमारी टीम से बदलाव के लिए कह सकते हैं।",
        footer: FOOTER,
        buttons: [quickReply("टीम से बात करें", "handoff"), staticLink("Quotation देखें", "/account/quotations")],
      },
    },
  },
  {
    key: "sample_ready",
    module: MODULE,
    name: "zolo_sample_ready",
    category: "UTILITY",
    status: DRAFT,
    event: { key: null, where: "No sample-request workflow exists (SalesOrderSample only stores files)" },
    params: { customer_name: P.customerName, rfq_number: rfqNumber },
    languages: {
      en: {
        header: "Sample ready",
        body: "Hi {{customer_name}}, the packaging sample for your enquiry *{{rfq_number}}* is ready.\n\nOur team will contact you to arrange how you would like to receive it.",
        footer: FOOTER,
        buttons: [quickReply("Talk to our team", "handoff")],
      },
    },
  },
  {
    key: "production_update",
    module: MODULE,
    name: "zolo_production_update",
    category: "UTILITY",
    status: DRAFT,
    event: { key: null, where: "No production-tracking module exists (admin Production page is a placeholder)" },
    params: {
      customer_name: P.customerName,
      order_number: P.orderNumber,
      production_stage: { example: "printing", source: "future production stage field" },
    },
    languages: {
      en: {
        header: "Production update",
        body: "Hi {{customer_name}}, here is an update on your order *{{order_number}}*.\n\nCurrent production stage: *{{production_stage}}*\n\nWe will keep you informed as it moves forward.",
        footer: FOOTER,
      },
    },
  },
];
