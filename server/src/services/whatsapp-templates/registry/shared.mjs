// Shared pieces for template definitions. Every link points at a page that
// exists in src/buyer/BuyerRoutes.tsx or src/seller, checked 18 Dec 2026 —
// no invented URLs.

import { SITE_ORIGIN } from "../validate.mjs";

export const FOOTER = "Zolo Packaging · One stop for all business";
export const MARKETING_FOOTER = "Reply STOP to unsubscribe";

export const page = (path) => `${SITE_ORIGIN}${path}`;

/** A URL button whose last path segment is filled at send time. */
export const dynamicLink = (text, path, urlParam, sample) => ({
  type: "URL",
  text,
  url: `${page(path)}{{1}}`,
  urlParam,
  example: `${page(path)}${sample}`,
});

export const staticLink = (text, path) => ({ type: "URL", text, url: page(path) });
export const quickReply = (text, action) => ({ type: "QUICK_REPLY", text, action });

/** Param definitions reused across modules. `source` names the verified field. */
export const P = Object.freeze({
  customerName: { example: "Rahul", source: "User.firstName" },
  orderNumber: { example: "ORD-10245", source: "Order.orderNumber" },
  orderId: { example: "clx8k2a0z0001", source: "Order.id (link only)" },
  orderTotal: { example: "₹12,500.00", source: "Order.grandTotalMinor, formatted as rupees" },
});

/** Status of a definition: "ready" has a real event in code; "draft" does not. */
export const READY = "ready";
export const DRAFT = "draft";
