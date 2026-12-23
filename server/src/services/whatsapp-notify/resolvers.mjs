// Resolves template values from VERIFIED database records. Each resolver
// re-reads the record named by the caller and checks two things before any
// message can be queued:
//   1. ownership — the record belongs to the recipient (buyer) or to the
//      recipient's seller organisation;
//   2. state — the record really is in the state the template announces
//      (payment PAID, refund processed, order CANCELLED, pickup scheduled…).
// So no caller, and no AI-generated text, can make the system confirm an
// order, payment, pickup or refund that the database does not show.

import { prisma } from "../../lib/prisma.mjs";
import { rupees } from "../whatsapp-context.mjs";

export class NotSendable extends Error {
  constructor(reason) {
    super(reason);
    this.name = "NotSendable";
  }
}

const IST_DATE = { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" };
const istDate = (d) => new Date(d).toLocaleDateString("en-IN", IST_DATE);
const PAID_STATUSES = new Set(["PAID", "SUCCESS"]);
// A shipment that is only PACKING has not left us yet.
const DISPATCHED_SHIPMENT = ["AWB_BOOKED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"];

function ensure(condition, reason) {
  if (!condition) throw new NotSendable(reason);
}

async function buyerOrder(orderId, userId) {
  const order = await prisma.order.findUnique({ where: { id: orderId }, include: { user: { select: { firstName: true } } } });
  ensure(order && order.userId === userId, "order not found for this customer");
  return order;
}

const orderBasics = (o) => ({ customer_name: o.user.firstName, order_number: o.orderNumber, order_id: o.id });

async function sellerMember(supplierProfileId, userId) {
  const profile = await prisma.supplierProfile.findUnique({ where: { id: supplierProfileId }, select: { organizationId: true, displayName: true, legalName: true } });
  ensure(profile, "seller not found");
  const member = await prisma.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: profile.organizationId, userId } },
    include: { user: { select: { firstName: true } } },
  });
  ensure(member, "recipient is not a member of this seller");
  return { contact_name: member.user.firstName, seller_name: profile.displayName || profile.legalName };
}

export const RESOLVERS = Object.freeze({
  async order_received({ entityId, userId }) {
    const o = await buyerOrder(entityId, userId);
    return { ...orderBasics(o), order_total: rupees(o.grandTotalMinor) };
  },
  async order_confirmed({ entityId, userId }) {
    const o = await buyerOrder(entityId, userId);
    ensure(!["PENDING", "CANCELLED"].includes(o.status), `order is ${o.status}, not confirmed`);
    return orderBasics(o);
  },
  async order_dispatched({ entityId, userId }) {
    const o = await buyerOrder(entityId, userId);
    const moving = await prisma.shipment.count({ where: { orderId: o.id, status: { in: DISPATCHED_SHIPMENT } } });
    ensure(["SHIPPED", "OUT_FOR_DELIVERY"].includes(o.status) || moving > 0, `order is ${o.status}, not dispatched`);
    const { customer_name, order_number } = orderBasics(o);
    return { customer_name, order_number };
  },
  async order_delivered({ entityId, userId }) {
    const o = await buyerOrder(entityId, userId);
    ensure(o.status === "DELIVERED", `order is ${o.status}, not delivered`);
    return orderBasics(o);
  },
  async order_cancelled({ entityId, userId }) {
    const o = await buyerOrder(entityId, userId);
    ensure(o.status === "CANCELLED", `order is ${o.status}, not cancelled`);
    const { customer_name, order_number } = orderBasics(o);
    return { customer_name, order_number };
  },
  async payment_received({ entityId, userId }) {
    const p = await prisma.payment.findUnique({ where: { id: entityId }, include: { order: { include: { user: { select: { firstName: true } } } } } });
    ensure(p && p.order.userId === userId, "payment not found for this customer");
    ensure(PAID_STATUSES.has(p.status), `payment is ${p.status}, not received`);
    return { customer_name: p.order.user.firstName, amount: rupees(p.amountMinor), order_number: p.order.orderNumber };
  },
  async refund_processed({ entityId, userId }) {
    const r = await prisma.refund.findUnique({ where: { id: entityId }, include: { payment: { include: { order: { include: { user: { select: { firstName: true } } } } } } } });
    ensure(r && r.payment.order.userId === userId, "refund not found for this customer");
    ensure(r.status === "processed", `refund is ${r.status}, not processed`);
    return { customer_name: r.payment.order.user.firstName, refund_amount: rupees(r.amountMinor), order_number: r.payment.order.orderNumber };
  },
  async enquiry_received({ entityId, userId }) {
    const rfq = await prisma.rfq.findUnique({ where: { id: entityId }, include: { user: { select: { firstName: true } } } });
    ensure(rfq && rfq.userId === userId, "enquiry not found for this customer");
    ensure(rfq.status !== "DRAFT", "enquiry is still a draft");
    return { customer_name: rfq.user.firstName, rfq_number: rfq.rfqNumber };
  },
  async quotation_ready({ entityId, userId }) {
    const q = await prisma.quotation.findUnique({ where: { id: entityId }, include: { rfq: { select: { rfqNumber: true } }, user: { select: { firstName: true } } } });
    ensure(q && q.userId === userId, "quotation not found for this customer");
    ensure(q.status === "SENT", `quotation is ${q.status}, not sent`);
    return { customer_name: q.user.firstName, quotation_number: q.quotationNumber, rfq_number: q.rfq.rfqNumber, quotation_total: rupees(q.grandTotalMinor) };
  },
  async recycling_request_received({ entityId, userId }) {
    const r = await recycling(entityId, userId);
    return { customer_name: r.user.firstName, request_number: r.requestNumber, material: r.material };
  },
  async pickup_confirmed({ entityId, userId }) {
    const r = await recycling(entityId, userId);
    ensure(r.status === "PICKUP_SCHEDULED" && r.pickupScheduledFor, "pickup is not scheduled");
    return { customer_name: r.user.firstName, request_number: r.requestNumber, pickup_date: istDate(r.pickupScheduledFor) };
  },
  async waste_collected({ entityId, userId }) {
    const r = await recycling(entityId, userId);
    ensure(["RECEIVED", "UNDER_VERIFICATION"].includes(r.status), `request is ${r.status}, not received`);
    return { customer_name: r.user.firstName, request_number: r.requestNumber };
  },
  async rewards_credited({ entityId, userId }) {
    const r = await recycling(entityId, userId);
    ensure(r.status === "APPROVED", `request is ${r.status}, not approved`);
    const tx = await prisma.ecoCreditTransaction.findFirst({ where: { userId, type: "RECYCLING_REWARD", source: "RecyclingRequest", referenceId: r.id } });
    ensure(tx && tx.amount > 0, "no reward credit was posted for this request");
    return { customer_name: r.user.firstName, credits: tx.amount.toLocaleString("en-IN"), request_number: r.requestNumber, balance: tx.balanceAfter.toLocaleString("en-IN") };
  },
  async seller_registration_received({ entityId, userId }) {
    const s = await prisma.supplierProfile.findUnique({ where: { id: entityId }, select: { status: true } });
    ensure(s && ["SUBMITTED", "UNDER_REVIEW"].includes(s.status), "application is not submitted");
    return sellerMember(entityId, userId);
  },
  async seller_approved({ entityId, userId }) {
    const s = await prisma.supplierProfile.findUnique({ where: { id: entityId }, select: { status: true } });
    ensure(s?.status === "APPROVED", "seller is not approved");
    return sellerMember(entityId, userId);
  },
  async listing_approved({ entityId, userId }) {
    const p = await prisma.product.findUnique({ where: { id: entityId }, select: { name: true, status: true, supplierProfileId: true } });
    ensure(p?.supplierProfileId, "listing not found");
    ensure(p.status === "active", `listing is ${p.status}, not live`);
    const { contact_name } = await sellerMember(p.supplierProfileId, userId);
    return { contact_name, product_name: p.name };
  },
  async payout_processed({ entityId, userId }) {
    const p = await prisma.payout.findUnique({ where: { id: entityId }, select: { supplierId: true, status: true, netPayableMinor: true, payoutNumber: true } });
    ensure(p, "payout not found");
    ensure(p.status === "PAID", `payout is ${p.status}, not paid`);
    const { contact_name } = await sellerMember(p.supplierId, userId);
    return { contact_name, payout_amount: rupees(p.netPayableMinor), payout_number: p.payoutNumber };
  },
});

async function recycling(id, userId) {
  const r = await prisma.recyclingRequest.findUnique({ where: { id }, include: { user: { select: { firstName: true } } } });
  ensure(r && r.userId === userId, "recycling request not found for this customer");
  return r;
}
