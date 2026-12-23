// Marketplace sellers (supplier onboarding, listings, payouts). Recipients are
// the seller organisation's users, not buyers. All four events exist; today
// they send in-app notices only (listing approval sends nothing).

import { FOOTER, READY, quickReply, staticLink } from "./shared.mjs";

const MODULE = "marketplace";
const sellerName = { example: "Sharma Packaging Works", source: "SupplierProfile.displayName ?? legalName" };
const contactName = { example: "Anita", source: "User.firstName (seller account user)" };
const sellerLink = (text) => staticLink(text, "/seller/dashboard");
// Unapproved sellers are redirected to onboarding, so applications link there.
const applicationLink = (text) => staticLink(text, "/seller/onboarding");

export default [
  {
    key: "seller_registration_received",
    module: MODULE,
    name: "zolo_seller_registration_received",
    category: "UTILITY",
    status: READY,
    event: { key: "SELLER_SUBMITTED", where: "services/onboarding.mjs submit" },
    params: { contact_name: contactName, seller_name: sellerName },
    languages: {
      en: {
        header: "Seller application received",
        body: "Hi {{contact_name}}, thank you for applying to sell on Zolo Packaging as *{{seller_name}}*.\n\nOur team is reviewing your details and documents. We will update you once the review is complete.",
        footer: FOOTER,
        buttons: [applicationLink("View application")],
      },
      hi: {
        header: "Seller आवेदन मिल गया",
        body: "नमस्ते {{contact_name}}, *{{seller_name}}* के रूप में Zolo Packaging पर बेचने के लिए आवेदन करने का धन्यवाद।\n\nहमारी टीम आपकी जानकारी और दस्तावेज़ों की जाँच कर रही है। जाँच पूरी होने पर हम आपको बताएँगे।",
        footer: FOOTER,
        buttons: [applicationLink("आवेदन देखें")],
      },
    },
  },
  {
    key: "seller_approved",
    module: MODULE,
    name: "zolo_seller_approved",
    category: "UTILITY",
    status: READY,
    event: { key: "SELLER_APPROVED", where: "services/admin.mjs approve" },
    params: { contact_name: contactName, seller_name: sellerName },
    languages: {
      en: {
        header: "Seller account approved",
        body: "Hi {{contact_name}}, *{{seller_name}}* has been approved as a seller on Zolo Packaging.\n\nYou can now sign in to the seller portal to add products and respond to enquiries.",
        footer: FOOTER,
        buttons: [sellerLink("Open seller portal")],
      },
      hi: {
        header: "Seller अकाउंट स्वीकृत",
        body: "नमस्ते {{contact_name}}, *{{seller_name}}* को Zolo Packaging पर seller के रूप में स्वीकृति मिल गई है।\n\nअब आप seller portal में sign in करके products जोड़ सकते हैं और enquiries का जवाब दे सकते हैं।",
        footer: FOOTER,
        buttons: [sellerLink("Seller portal खोलें")],
      },
    },
  },
  {
    key: "listing_approved",
    module: MODULE,
    name: "zolo_listing_approved",
    category: "UTILITY",
    status: READY,
    event: { key: "LISTING_APPROVED", where: "services/seller-products.mjs approveListing (no notification today)" },
    params: {
      contact_name: contactName,
      product_name: { example: "5-ply corrugated box 12x10x8", source: "Product.name" },
    },
    languages: {
      en: {
        header: "Product listing approved",
        body: "Hi {{contact_name}}, your product *{{product_name}}* has been approved and is now live on Zolo Packaging.\n\nYou can manage it anytime from the seller portal.",
        footer: FOOTER,
        buttons: [sellerLink("Open seller portal")],
      },
      hi: {
        header: "Product listing स्वीकृत",
        body: "नमस्ते {{contact_name}}, आपका product *{{product_name}}* स्वीकृत हो गया है और अब Zolo Packaging पर live है।\n\nआप इसे कभी भी seller portal से manage कर सकते हैं।",
        footer: FOOTER,
        buttons: [sellerLink("Seller portal खोलें")],
      },
    },
  },
  {
    key: "payout_processed",
    module: MODULE,
    name: "zolo_payout_processed",
    category: "UTILITY",
    status: READY,
    event: { key: "PAYOUT_PAID", where: "services/payouts.mjs markPaid" },
    params: {
      contact_name: contactName,
      payout_amount: { example: "₹36,400.00", source: "Payout.netPayableMinor, formatted as rupees" },
      payout_number: { example: "PO-1007", source: "Payout.payoutNumber" },
    },
    languages: {
      en: {
        header: "Payout processed",
        body: "Hi {{contact_name}}, your payout of *{{payout_amount}}* (reference {{payout_number}}) has been processed.\n\nIf you have any questions about this settlement, reply to this message and our team will help.",
        footer: FOOTER,
        buttons: [quickReply("Talk to our team", "handoff")],
      },
      hi: {
        header: "Payout प्रोसेस हो गया",
        body: "नमस्ते {{contact_name}}, आपका *{{payout_amount}}* का payout (रेफरेंस {{payout_number}}) प्रोसेस हो गया है।\n\nइस settlement के बारे में कोई सवाल हो तो इस message का जवाब दें, हमारी टीम मदद करेगी।",
        footer: FOOTER,
        buttons: [quickReply("टीम से बात करें", "handoff")],
      },
    },
  },
];
