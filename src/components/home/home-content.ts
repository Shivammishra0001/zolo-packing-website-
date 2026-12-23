// ============================================================
// Homepage copy, links and imagery — one place to edit.
//
// What is NOT here: products, prices, stock, ratings. Those come only from the
// live catalogue (useBuyerProducts). Category tiles carry a curated label and
// image, but their LINK is resolved against the live category tree at render
// time (see useCategoryLinks), so a tile always lands on real products.
//
// Images are optimised copies (AVIF + JPEG fallback) of photographs already in
// /images; the originals there are untouched.
// ============================================================

import corrugated360 from "../../assets/home/corrugated-360.jpg";
import corrugated360a from "../../assets/home/corrugated-360.avif";
import corrugated720 from "../../assets/home/corrugated-720.jpg";
import corrugated720a from "../../assets/home/corrugated-720.avif";
import mailerBox360 from "../../assets/home/mailer-box-360.jpg";
import mailerBox360a from "../../assets/home/mailer-box-360.avif";
import mailerBox720 from "../../assets/home/mailer-box-720.jpg";
import mailerBox720a from "../../assets/home/mailer-box-720.avif";
import paperBag360 from "../../assets/home/paper-bag-360.jpg";
import paperBag360a from "../../assets/home/paper-bag-360.avif";
import paperBag720 from "../../assets/home/paper-bag-720.jpg";
import paperBag720a from "../../assets/home/paper-bag-720.avif";
import labels360 from "../../assets/home/labels-360.jpg";
import labels360a from "../../assets/home/labels-360.avif";
import tape360 from "../../assets/home/tape-360.jpg";
import tape360a from "../../assets/home/tape-360.avif";
import pouch360 from "../../assets/home/pouch-360.jpg";
import pouch360a from "../../assets/home/pouch-360.avif";
import pouch720 from "../../assets/home/pouch-720.jpg";
import pouch720a from "../../assets/home/pouch-720.avif";
import giftBox360 from "../../assets/home/gift-box-360.jpg";
import giftBox360a from "../../assets/home/gift-box-360.avif";
import ecoMailer360 from "../../assets/home/eco-mailer-360.jpg";
import ecoMailer360a from "../../assets/home/eco-mailer-360.avif";
import ecoMailer720 from "../../assets/home/eco-mailer-720.jpg";
import ecoMailer720a from "../../assets/home/eco-mailer-720.avif";
import customMailer360 from "../../assets/home/custom-mailer-360.jpg";
import customMailer360a from "../../assets/home/custom-mailer-360.avif";
import magneticBox720 from "../../assets/home/magnetic-box-720.jpg";
import magneticBox720a from "../../assets/home/magnetic-box-720.avif";
import heroCustom900 from "../../assets/home/hero-custom-900.jpg";
import heroCustom900a from "../../assets/home/hero-custom-900.avif";
import heroCustom1600a from "../../assets/home/hero-custom-1600.avif";
import catPouches from "../../assets/home/cat-pouches-240.jpg";
import catPouchesA from "../../assets/home/cat-pouches-240.avif";
import catJars from "../../assets/home/cat-jars-240.jpg";
import catJarsA from "../../assets/home/cat-jars-240.avif";
import catTapes from "../../assets/home/cat-tapes-240.jpg";
import catTapesA from "../../assets/home/cat-tapes-240.avif";

/** An image with an AVIF source and a JPEG fallback. */
export interface Img { avif: string; jpg: string; alt: string; w: number; h: number }
const img = (avif: string, jpg: string, alt: string, w = 360, h = 360): Img => ({ avif, jpg, alt, w, h });

// ---------------------------------------------------------------------------
// Categories (Section 2 tiles + Section 6 grid)
// ---------------------------------------------------------------------------
export interface CategoryEntry {
  key: string;
  name: string;
  /** Short line for the Shop Products grid. */
  blurb: string;
  image: Img;
  /** Matched against live category / subcategory names and slugs. */
  match: RegExp;
  /** Used when no live category matches. */
  search: string;
}

export const CATEGORIES: CategoryEntry[] = [
  { key: "corrugated", name: "Corrugated Boxes", blurb: "Sturdy shipping cartons in standard and custom sizes.", image: img(corrugated360a, corrugated360, "An open corrugated cardboard box"), match: /corrugat|shipping.?box|carton|^boxes$/i, search: "corrugated box" },
  { key: "mailer", name: "Mailer Boxes", blurb: "Self-locking mailers for e-commerce and subscription orders.", image: img(mailerBox360a, mailerBox360, "A kraft mailer box with a printed logo"), match: /mailer.?box|^mailers?$/i, search: "mailer box" },
  { key: "paper-bags", name: "Paper Bags", blurb: "Kraft and printed carry bags for retail counters.", image: img(paperBag360a, paperBag360, "A brown kraft paper carry bag"), match: /paper.?bag|^bags$/i, search: "paper bag" },
  { key: "labels", name: "Labels", blurb: "Printed stickers and product labels on rolls.", image: img(labels360a, labels360, "A roll of printed round labels"), match: /label|sticker/i, search: "label" },
  { key: "tapes", name: "Tapes", blurb: "Clear, printed and fragile packing tapes.", image: img(tape360a, tape360, "A roll of clear packing tape"), match: /tape/i, search: "tape" },
  { key: "pouches", name: "Pouches", blurb: "Stand-up and flat pouches for food and retail.", image: img(pouch360a, pouch360, "A dark green stand-up pouch with a printed label"), match: /pouch|flexible/i, search: "pouch" },
  { key: "gift", name: "Gift Packaging", blurb: "Rigid and ribbon gift boxes for festive orders.", image: img(giftBox360a, giftBox360, "A kraft gift box tied with a ribbon"), match: /gift/i, search: "gift" },
  { key: "eco", name: "Eco Products", blurb: "Compostable and recyclable packaging options.", image: img(ecoMailer360a, ecoMailer360, "A compostable mailer bag"), match: /eco|compost|sustainab|biodegrad/i, search: "eco" },
];

/** The ninth Shop Products card: custom work goes to the quote builder. */
export const CUSTOM_PACKAGING = {
  key: "custom",
  name: "Custom Packaging",
  blurb: "Your size, print and material — send your spec for a quote.",
  image: img(customMailer360a, customMailer360, "A printed mailer box with a custom logo"),
  to: "/rfq",
};

// ---------------------------------------------------------------------------
// Shop by Category strip (Section 2) — round tiles after the "All Stock" tile.
// A tile without `image` shows its `short` label inside the circle instead.
// ---------------------------------------------------------------------------
export interface StripEntry {
  key: string;
  name: string;
  short?: string;
  image?: Img;
  match: RegExp;
  search: string;
}

export const CATEGORY_STRIP: StripEntry[] = [
  { key: "corrugated", name: "Corrugated", image: img(corrugated360a, corrugated360, ""), match: /corrugat|shipping.?box|carton/i, search: "corrugated" },
  { key: "mailer", name: "Mailer Boxes", short: "Mailers", match: /mailer/i, search: "mailer box" },
  { key: "pouches", name: "Pouches", image: img(catPouchesA, catPouches, "", 240, 240), match: /pouch/i, search: "pouch" },
  { key: "jars", name: "Cosmetic Jars", image: img(catJarsA, catJars, "", 240, 240), match: /cosmetic|jar/i, search: "jar" },
  { key: "tapes", name: "BOPP Tapes", image: img(catTapesA, catTapes, "", 240, 240), match: /bopp|tape/i, search: "tape" },
  { key: "gift", name: "Gift & Rigid", image: img(giftBox360a, giftBox360, ""), match: /gift|rigid/i, search: "gift" },
];

// ---------------------------------------------------------------------------
// Hero slides (Section 3)
// ---------------------------------------------------------------------------
export interface Slide {
  key: string;
  eyebrow: string;
  title: [string, string];
  body: string;
  points: string[];
  cta: { label: string; to: string };
  tone: "warm" | "green" | "neutral";
  /** "photo" fills the right half; "products" sets cut-outs on the slide tint. */
  media: { kind: "photo"; image: Img; srcSet: string } | { kind: "products"; images: Img[] };
}

export const SLIDES: Slide[] = [
  {
    key: "custom",
    eyebrow: "Custom packaging",
    title: ["Custom Packaging", "for Every Business"],
    body: "Boxes, bags and labels made to your size and printed with your brand.",
    points: ["Packaging", "Branding", "Promotion", "Export guidance"],
    cta: { label: "Get a Custom Quote", to: "/rfq" },
    tone: "warm",
    media: {
      kind: "photo",
      image: img(heroCustom900a, heroCustom900, "Branded kraft, pink and dark green gift boxes on a table", 900, 478),
      srcSet: `${heroCustom900a} 900w, ${heroCustom1600a} 1600w`,
    },
  },
  {
    key: "rewards",
    eyebrow: "Zolo Rewards",
    title: ["Recycle and Earn", "Zolo Rewards"],
    body: "Send back used cartons and paper packaging. Approved recycling earns Eco Credits you can redeem as a coupon.",
    points: ["Paper waste collection", "Responsible recycling", "Redeem on your next order"],
    cta: { label: "Explore Zolo Rewards", to: "/zolo-rewards" },
    tone: "green",
    media: {
      kind: "products",
      images: [
        img(corrugated720a, corrugated720, "A used corrugated carton ready for recycling", 720, 720),
        img(ecoMailer720a, ecoMailer720, "A compostable mailer bag", 720, 720),
      ],
    },
  },
  {
    key: "one-stop",
    eyebrow: "Zolo Packaging",
    title: ["One Stop for", "All Business"],
    body: "Packaging, branding, promotion and a marketplace for small businesses — from one team.",
    points: ["Ready-stock packaging", "Branding and promotion", "Marketplace for micro businesses"],
    cta: { label: "Explore Products", to: "/products" },
    tone: "neutral",
    media: {
      kind: "products",
      images: [
        img(paperBag720a, paperBag720, "A kraft paper carry bag", 720, 720),
        img(mailerBox720a, mailerBox720, "A kraft mailer box", 720, 720),
        img(pouch720a, pouch720, "A stand-up pouch", 720, 720),
      ],
    },
  },
];

// ---------------------------------------------------------------------------
// Our Services — eight cards, each going to the page that actually delivers it.
// Custom printing and bulk quotes start in the quote builder (/rfq, which takes
// artwork uploads). 3D Design goes to the homepage banner that says the 3D
// designer is coming soon: there is no 3D design module yet, so no copy or link
// may imply one.
// ---------------------------------------------------------------------------
export type ServiceKey =
  | "packaging" | "printing" | "design3d" | "bulk"
  | "branding" | "identity" | "promotion" | "export";

export interface HomeService { key: ServiceKey; name: string; text: string; to: string }

export const SERVICES: readonly HomeService[] = [
  { key: "packaging", name: "Packaging", text: "Ready-stock and custom packaging from our catalogue.", to: "/products" },
  { key: "printing", name: "Custom Printing", text: "Your logo and artwork printed on boxes, bags and pouches.", to: "/rfq" },
  { key: "design3d", name: "3D Design", text: "Share your size and logo; our team sends a packaging mockup. 3D preview coming soon.", to: "/#design-3d" },
  { key: "bulk", name: "Bulk Quotation", text: "One request for large quantities, with your sizes and specs.", to: "/rfq" },
  { key: "branding", name: "Branding", text: "Logos, labels and brand identity through AdSens by Zolo.", to: "/adsens#services" },
  { key: "identity", name: "Digital Identity", text: "Website and online presence for your brand through AdSens by Zolo.", to: "/adsens#services" },
  { key: "promotion", name: "Promotion", text: "Social media, ads and content to help you sell more.", to: "/adsens" },
  { key: "export", name: "Export", text: "Guidance on export-ready packaging and documentation.", to: "/marketplace/apply?journey=BUSINESS&support=export" },
];

// ---------------------------------------------------------------------------
// Promotional banners (Sections 7 and 8)
// ---------------------------------------------------------------------------
export const MARKETPLACE_BANNER = {
  title: "Z4 Marketplace",
  body: "A platform to support micro businesses, artisans and women entrepreneurs.",
  benefits: [
    { key: "sell", label: "Sell Your Products", text: "Get listed once Zolo verifies your business.", to: "/marketplace/apply?journey=BUSINESS&support=marketplace" },
    { key: "resources", label: "Get Resources", text: "Guides, mentoring and starter support.", to: "/marketplace#resources" },
    { key: "fund", label: "Fund Your Ideas", text: "Register interest with sponsors — no money is collected here.", to: "/marketplace#helping-hand" },
  ],
  cta: { label: "Explore Marketplace", to: "/marketplace" },
};

/*
 * There is no 3D packaging design module in this codebase yet (three.js is
 * installed but not used, and the admin Templates module has no backend).
 * The banner therefore says so, and its CTA goes to the quote builder, which
 * already takes dimensions and logo/artwork uploads for custom packaging.
 */
export const DESIGN_BANNER = {
  badge: "3D preview coming soon",
  title: ["Design Your Packaging", "in 3D"] as [string, string],
  body: "Add your product dimensions and upload your logo in a custom quote. Our design team sends back a packaging mockup while the interactive 3D designer is being built.",
  steps: ["Add dimensions", "Upload your logo", "Get a design mockup"],
  cta: { label: "Start Your Custom Design", to: "/rfq" },
  image: img(magneticBox720a, magneticBox720, "A plain magnetic-closure box ready for a custom print", 720, 576),
};
