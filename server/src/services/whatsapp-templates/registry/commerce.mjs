// E-commerce order lifecycle. Triggers are the existing NOTIFICATION_EVENTS
// fired from services/orders.mjs and services/payment-requests.mjs.
// "Received" (customer placed it) and "confirmed" (our team confirmed it) are
// separate on purpose: a placed order is still PENDING.

import { FOOTER, P, READY, dynamicLink, quickReply, staticLink } from "./shared.mjs";

const MODULE = "ecommerce";

export default [
  {
    key: "order_received",
    module: MODULE,
    name: "zolo_order_received",
    category: "UTILITY",
    status: READY,
    event: { key: "ORDER_CREATED", where: "services/orders.mjs placeOrder" },
    params: { customer_name: P.customerName, order_number: P.orderNumber, order_total: P.orderTotal, order_id: P.orderId },
    languages: {
      en: {
        header: "Order received",
        body: "Hi {{customer_name}}, thank you for your order with Zolo Packaging.\n\nOrder number: *{{order_number}}*\nOrder value: {{order_total}}\n\nOur team will review it and confirm shortly. You can view your order anytime from your account.",
        footer: FOOTER,
        buttons: [dynamicLink("View order", "/account/orders/", "order_id", "clx8k2a0z0001")],
      },
      hi: {
        header: "ऑर्डर प्राप्त हुआ",
        body: "नमस्ते {{customer_name}}, Zolo Packaging से ऑर्डर करने के लिए धन्यवाद।\n\nऑर्डर नंबर: *{{order_number}}*\nऑर्डर राशि: {{order_total}}\n\nहमारी टीम इसकी जाँच करके जल्द ही पुष्टि करेगी। आप अपने अकाउंट में कभी भी अपना ऑर्डर देख सकते हैं।",
        footer: FOOTER,
        buttons: [dynamicLink("ऑर्डर देखें", "/account/orders/", "order_id", "clx8k2a0z0001")],
      },
    },
  },
  {
    key: "order_confirmed",
    module: MODULE,
    name: "zolo_order_confirmed",
    category: "UTILITY",
    status: READY,
    event: { key: "ORDER_CONFIRMED", where: "services/orders.mjs adminUpdateStatus (CONFIRMED)" },
    params: { customer_name: P.customerName, order_number: P.orderNumber, order_id: P.orderId },
    languages: {
      en: {
        header: "Order confirmed",
        body: "Hi {{customer_name}}, your order *{{order_number}}* has been confirmed by our team and is now being prepared.\n\nWe will message you again when it is dispatched.",
        footer: FOOTER,
        buttons: [dynamicLink("View order", "/account/orders/", "order_id", "clx8k2a0z0001")],
      },
      hi: {
        header: "ऑर्डर की पुष्टि हो गई",
        body: "नमस्ते {{customer_name}}, हमारी टीम ने आपके ऑर्डर *{{order_number}}* की पुष्टि कर दी है और इसकी तैयारी शुरू हो गई है।\n\nऑर्डर भेजे जाने पर हम आपको फिर से message करेंगे।",
        footer: FOOTER,
        buttons: [dynamicLink("ऑर्डर देखें", "/account/orders/", "order_id", "clx8k2a0z0001")],
      },
    },
  },
  {
    key: "payment_received",
    module: MODULE,
    name: "zolo_payment_received",
    category: "UTILITY",
    status: READY,
    event: { key: "PAYMENT_RECEIVED", where: "orders.mjs adminUpdatePayment (PAID) · payment-requests.mjs approve" },
    params: {
      customer_name: P.customerName,
      amount: { example: "₹5,000.00", source: "Payment.amountMinor (status PAID/SUCCESS), formatted as rupees" },
      order_number: P.orderNumber,
    },
    languages: {
      en: {
        header: "Payment received",
        body: "Hi {{customer_name}}, we have received your payment of *{{amount}}* for order *{{order_number}}*.\n\nThank you for choosing Zolo Packaging. You can see all your payments in your account.",
        footer: FOOTER,
        buttons: [staticLink("View payments", "/account/payments")],
      },
      hi: {
        header: "भुगतान प्राप्त हुआ",
        body: "नमस्ते {{customer_name}}, ऑर्डर *{{order_number}}* के लिए आपका *{{amount}}* का भुगतान हमें मिल गया है।\n\nZolo Packaging चुनने के लिए धन्यवाद। आप अपने सभी भुगतान अपने अकाउंट में देख सकते हैं।",
        footer: FOOTER,
        buttons: [staticLink("भुगतान देखें", "/account/payments")],
      },
    },
  },
  {
    key: "order_dispatched",
    module: MODULE,
    name: "zolo_order_dispatched",
    category: "UTILITY",
    status: READY,
    event: { key: "SHIPMENT_DISPATCHED", where: "orders.mjs adminUpdateStatus (SHIPPED) · adminAddShipmentEvent (AWB_BOOKED)" },
    params: { customer_name: P.customerName, order_number: P.orderNumber },
    languages: {
      en: {
        header: "Order dispatched",
        body: "Hi {{customer_name}}, good news! Your order *{{order_number}}* has been dispatched and is on its way.\n\nTap below to see the courier and tracking details.",
        footer: FOOTER,
        buttons: [staticLink("Track order", "/account/tracking")],
      },
      hi: {
        header: "ऑर्डर भेज दिया गया",
        body: "नमस्ते {{customer_name}}, आपका ऑर्डर *{{order_number}}* भेज दिया गया है और आप तक पहुँचने के रास्ते में है।\n\nकूरियर और ट्रैकिंग की जानकारी देखने के लिए नीचे टैप करें।",
        footer: FOOTER,
        buttons: [staticLink("ऑर्डर ट्रैक करें", "/account/tracking")],
      },
    },
  },
  {
    key: "order_delivered",
    module: MODULE,
    name: "zolo_order_delivered",
    category: "UTILITY",
    status: READY,
    event: { key: "ORDER_DELIVERED", where: "orders.mjs adminUpdateStatus (DELIVERED) · adminAddShipmentEvent (DELIVERED)" },
    params: { customer_name: P.customerName, order_number: P.orderNumber, order_id: P.orderId },
    languages: {
      en: {
        header: "Order delivered",
        body: "Hi {{customer_name}}, your order *{{order_number}}* has been delivered.\n\nWe hope the packaging works well for your business. If anything is not right, reply to this message and our team will help.",
        footer: FOOTER,
        buttons: [quickReply("Talk to our team", "handoff"), dynamicLink("View order", "/account/orders/", "order_id", "clx8k2a0z0001")],
      },
      hi: {
        header: "ऑर्डर डिलीवर हो गया",
        body: "नमस्ते {{customer_name}}, आपका ऑर्डर *{{order_number}}* डिलीवर हो गया है।\n\nहमें उम्मीद है कि पैकेजिंग आपके बिज़नेस के लिए सही रहेगी। कोई भी समस्या हो तो इस message का जवाब दें, हमारी टीम मदद करेगी।",
        footer: FOOTER,
        buttons: [quickReply("टीम से बात करें", "handoff"), dynamicLink("ऑर्डर देखें", "/account/orders/", "order_id", "clx8k2a0z0001")],
      },
    },
  },
  {
    key: "order_cancelled",
    module: MODULE,
    name: "zolo_order_cancelled",
    category: "UTILITY",
    status: READY,
    event: { key: "ORDER_CANCELLED", where: "orders.mjs adminUpdateStatus (CANCELLED) · cancelMyOrder (no notification today)" },
    params: { customer_name: P.customerName, order_number: P.orderNumber },
    languages: {
      en: {
        header: "Order cancelled",
        body: "Hi {{customer_name}}, your order *{{order_number}}* has been cancelled.\n\nIf you have any questions about this cancellation, reply to this message and our team will help you.",
        footer: FOOTER,
        buttons: [quickReply("Talk to our team", "handoff")],
      },
      hi: {
        header: "ऑर्डर रद्द कर दिया गया",
        body: "नमस्ते {{customer_name}}, आपका ऑर्डर *{{order_number}}* रद्द कर दिया गया है।\n\nइस बारे में कोई सवाल हो तो इस message का जवाब दें, हमारी टीम आपकी मदद करेगी।",
        footer: FOOTER,
        buttons: [quickReply("टीम से बात करें", "handoff")],
      },
    },
  },
  {
    key: "refund_processed",
    module: MODULE,
    name: "zolo_refund_processed",
    category: "UTILITY",
    status: READY,
    event: { key: "REFUND_UPDATE", where: "orders.mjs adminCreateRefund · crm.mjs refundPayment · returns.mjs adminCompleteRefund (Refund.status processed only)" },
    params: {
      customer_name: P.customerName,
      refund_amount: { example: "₹2,000.00", source: "Refund.amountMinor (status processed), formatted as rupees" },
      order_number: P.orderNumber,
    },
    languages: {
      en: {
        header: "Refund processed",
        body: "Hi {{customer_name}}, we have processed a refund of *{{refund_amount}}* for order *{{order_number}}*.\n\nThe time it takes to reach your account depends on your bank or payment method.",
        footer: FOOTER,
        buttons: [staticLink("View payments", "/account/payments")],
      },
      hi: {
        header: "रिफंड प्रोसेस हो गया",
        body: "नमस्ते {{customer_name}}, ऑर्डर *{{order_number}}* के लिए *{{refund_amount}}* का रिफंड हमने प्रोसेस कर दिया है।\n\nआपके अकाउंट में पहुँचने का समय आपके बैंक या भुगतान के तरीके पर निर्भर करता है।",
        footer: FOOTER,
        buttons: [staticLink("भुगतान देखें", "/account/payments")],
      },
    },
  },
];
