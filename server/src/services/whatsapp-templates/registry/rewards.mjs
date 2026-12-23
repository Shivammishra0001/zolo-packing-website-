// Zolo Rewards = recycling requests + eco credits (services/recycling.mjs,
// services/eco-credits.mjs). There is no collector entity and no waste
// estimate step, so those two stay drafts. Weight is never quoted: it is only
// final after our team verifies the material.

import { DRAFT, FOOTER, P, READY, quickReply, staticLink } from "./shared.mjs";

const MODULE = "zolo_rewards";
const requestNumber = { example: "RCY-2026-000123", source: "RecyclingRequest.requestNumber" };
const material = { example: "corrugated cardboard", source: "RecyclingRequest.material" };
const recycleLink = (text) => staticLink(text, "/account/recycle");

export default [
  {
    key: "recycling_request_received",
    module: MODULE,
    name: "zolo_recycling_request_received",
    category: "UTILITY",
    status: READY,
    event: { key: "RECYCLING_CREATED", where: "services/recycling.mjs createRequest (in-app only today)" },
    params: { customer_name: P.customerName, request_number: requestNumber, material },
    languages: {
      en: {
        header: "Recycling request received",
        body: "Hi {{customer_name}}, thank you for choosing to recycle with Zolo Rewards.\n\nRequest: *{{request_number}}*\nMaterial: {{material}}\n\nOur team will review it and contact you about the pickup.",
        footer: FOOTER,
        buttons: [recycleLink("View request")],
      },
      hi: {
        header: "रीसाइक्लिंग अनुरोध मिल गया",
        body: "नमस्ते {{customer_name}}, Zolo Rewards के साथ रीसाइक्लिंग करने के लिए धन्यवाद।\n\nअनुरोध: *{{request_number}}*\nसामग्री: {{material}}\n\nहमारी टीम इसकी जाँच करके पिकअप के बारे में आपसे संपर्क करेगी।",
        footer: FOOTER,
        buttons: [recycleLink("अनुरोध देखें")],
      },
    },
  },
  {
    key: "pickup_confirmed",
    module: MODULE,
    name: "zolo_pickup_confirmed",
    category: "UTILITY",
    status: READY,
    event: { key: "RECYCLING_PICKUP_SCHEDULED", where: "services/recycling.mjs adminSchedulePickup" },
    params: {
      customer_name: P.customerName,
      request_number: requestNumber,
      pickup_date: { example: "20 Dec 2026", source: "RecyclingRequest.pickupScheduledFor (IST date); not sent when empty" },
    },
    languages: {
      en: {
        header: "Pickup confirmed",
        body: "Hi {{customer_name}}, the pickup for your recycling request *{{request_number}}* is scheduled for *{{pickup_date}}*.\n\nPlease keep the material packed and ready. Our team will contact you if anything changes.",
        footer: FOOTER,
        buttons: [quickReply("Talk to our team", "handoff"), recycleLink("View request")],
      },
      hi: {
        header: "पिकअप तय हो गया",
        body: "नमस्ते {{customer_name}}, आपके रीसाइक्लिंग अनुरोध *{{request_number}}* का पिकअप *{{pickup_date}}* को तय किया गया है।\n\nकृपया सामग्री पैक करके तैयार रखें। कोई बदलाव होने पर हमारी टीम आपसे संपर्क करेगी।",
        footer: FOOTER,
        buttons: [quickReply("टीम से बात करें", "handoff"), recycleLink("अनुरोध देखें")],
      },
    },
  },
  {
    key: "waste_collected",
    module: MODULE,
    name: "zolo_waste_collected",
    category: "UTILITY",
    status: READY,
    event: { key: "RECYCLING_RECEIVED", where: "services/recycling.mjs adminMarkReceived" },
    params: { customer_name: P.customerName, request_number: requestNumber },
    languages: {
      en: {
        header: "Material received",
        body: "Hi {{customer_name}}, we have received the material for your recycling request *{{request_number}}*.\n\nOur team will now verify it. Your reward credits are confirmed only after this check.",
        footer: FOOTER,
        buttons: [recycleLink("View request")],
      },
      hi: {
        header: "सामग्री प्राप्त हुई",
        body: "नमस्ते {{customer_name}}, आपके रीसाइक्लिंग अनुरोध *{{request_number}}* की सामग्री हमें मिल गई है।\n\nअब हमारी टीम इसकी जाँच करेगी। जाँच पूरी होने के बाद ही आपके reward credits तय होंगे।",
        footer: FOOTER,
        buttons: [recycleLink("अनुरोध देखें")],
      },
    },
  },
  {
    key: "rewards_credited",
    module: MODULE,
    name: "zolo_rewards_credited",
    category: "UTILITY",
    status: READY,
    event: { key: "RECYCLING_APPROVED", where: "services/recycling.mjs adminApprove (posts the RECYCLING_REWARD transaction)" },
    params: {
      customer_name: P.customerName,
      credits: { example: "250", source: "EcoCreditTransaction.amount (RECYCLING_REWARD)" },
      request_number: requestNumber,
      balance: { example: "1,250", source: "EcoCreditTransaction.balanceAfter" },
    },
    languages: {
      en: {
        header: "Rewards credited",
        body: "Hi {{customer_name}}, *{{credits}} Zolo Rewards credits* have been added to your account for recycling request {{request_number}}.\n\nYour credit balance is now *{{balance}}*. Thank you for recycling with us.",
        footer: FOOTER,
        buttons: [recycleLink("View rewards")],
      },
      hi: {
        header: "Rewards credits जोड़ दिए गए",
        body: "नमस्ते {{customer_name}}, रीसाइक्लिंग अनुरोध {{request_number}} के लिए आपके अकाउंट में *{{credits}} Zolo Rewards credits* जोड़ दिए गए हैं।\n\nअब आपका credit balance *{{balance}}* है। हमारे साथ रीसाइक्लिंग करने के लिए धन्यवाद।",
        footer: FOOTER,
        buttons: [recycleLink("Rewards देखें")],
      },
    },
  },
  {
    key: "waste_estimate",
    module: MODULE,
    name: "zolo_waste_estimate",
    category: "UTILITY",
    status: DRAFT,
    event: { key: null, where: "No estimate step exists; credits are only calculated at verification" },
    params: {
      customer_name: P.customerName,
      request_number: requestNumber,
      estimated_credits: { example: "200", source: "future estimate field" },
    },
    languages: {
      en: {
        header: "Estimated rewards",
        body: "Hi {{customer_name}}, based on the details of recycling request *{{request_number}}*, the estimated reward is about *{{estimated_credits}} credits*.\n\nThis is an estimate. The final credits are confirmed only after our team verifies the material.",
        footer: FOOTER,
      },
    },
  },
  {
    key: "collector_assigned",
    module: MODULE,
    name: "zolo_collector_assigned",
    category: "UTILITY",
    status: DRAFT,
    event: { key: null, where: "No collector / pickup-agent entity exists" },
    params: {
      customer_name: P.customerName,
      request_number: requestNumber,
      collector_name: { example: "Suresh", source: "future collector record" },
    },
    languages: {
      en: {
        header: "Pickup partner assigned",
        body: "Hi {{customer_name}}, *{{collector_name}}* from our team will collect the material for recycling request {{request_number}}.\n\nPlease keep the material packed and ready for pickup.",
        footer: FOOTER,
      },
    },
  },
];
