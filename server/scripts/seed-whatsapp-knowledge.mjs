// Seed the WhatsApp assistant's knowledge base with facts the website itself
// states (verified against the storefront code on 2026-12-18).
//
//   node --env-file=.env scripts/seed-whatsapp-knowledge.mjs
//
// Idempotent and non-destructive: an entry is created only when its title does
// not exist yet, so an admin's later edits are never overwritten.
//
// Deliberately NOT seeded — the business must write these, the assistant will
// not guess them: delivery times and charges, return/refund policy, sample
// policy, international shipping, GST details.
import { prisma } from "../src/lib/prisma.mjs";

const ENTRIES = [
  {
    title: "Custom and bulk packaging quotes",
    content:
      "Customers request a bulk or custom packaging quote at zolopacking.com/rfq. They can add several products to one request with quantities and specifications, " +
      "describe what they need in plain words, and attach artwork or a requirement sheet (PDF, AI, CDR, SVG, PNG, JPG, Excel, CSV, Word). " +
      "All products in the request are sent together as one quotation request, and the Zolo team replies with a quotation. " +
      "Products shown without a fixed price are priced on quotation.",
  },
  {
    title: "Order tracking",
    content:
      "Customers can track an order on the website at zolopacking.com/order-tracking (the 'Track order' link in the header) after signing in. " +
      "On WhatsApp, order details are shared only when this WhatsApp number belongs to the customer's Zolo account.",
  },
  {
    title: "Zolo Rewards recycling",
    content:
      "Zolo Rewards lets customers recycle used packaging for Eco Credits (not cash) at zolopacking.com/zolo-rewards. " +
      "The customer submits a recycling request with an estimated quantity; the Zolo team verifies the material and the actual weight, " +
      "and credits are calculated from the active rate for that material only after verification. Eco Credits can be redeemed for a discount coupon when redemption is enabled. " +
      "Recycling is separate from product returns.",
  },
  {
    title: "Zolo Marketplace for small businesses",
    content:
      "Zolo Marketplace is a directory that helps micro and small businesses get discovered. A business applies at zolopacking.com/marketplace/apply. " +
      "A business is listed publicly only with its owner's consent, and personal contact details are not published.",
  },
  {
    title: "Contact Zolo Packaging",
    content: "Phone: +91 95827 12626. Email: contact@zolopacking.com. Website: zolopacking.com/contact.",
  },
  {
    title: "Minimum order quantity",
    content: "Every product has its own minimum order quantity (MOQ), shown on its product page. Quantities below the MOQ cannot be ordered online; the customer can ask for a quote instead.",
  },
];

let created = 0;
for (const entry of ENTRIES) {
  const exists = await prisma.whatsAppKnowledge.findUnique({ where: { title: entry.title }, select: { id: true } });
  if (exists) continue;
  await prisma.whatsAppKnowledge.create({ data: entry });
  created += 1;
}
console.log(`WhatsApp knowledge: ${created} created, ${ENTRIES.length - created} already present.`);
await prisma.$disconnect();
