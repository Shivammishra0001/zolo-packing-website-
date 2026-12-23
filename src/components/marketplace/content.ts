import type { Journey, PartnerType } from "@/lib/api/marketplace";

/* =========================================================
   Zolo Marketplace — all page copy in one place.

   Rules (docs/MARKETPLACE.md):
   * Never promise a service Zolo cannot deliver today — each service says
     where it is available, and Export is marked guidance-only.
   * No invented numbers, sellers, stories, affiliations or funding totals.
     Figures come from the API; resources come from the CMS.
   * Recycling, pickups and reward points belong to Zolo Rewards, not here.
   ========================================================= */

export const PAGE_TITLE = "Zolo Marketplace | Grow Your Small Business";
export const PAGE_DESCRIPTION =
  "Start, grow and sell with Zolo: affordable packaging, branding, promotion, export guidance and a marketplace for micro businesses, home-based sellers and women entrepreneurs.";

export const APPLY = "/marketplace/apply";
export const PARTNER = "/marketplace/partner";

/** Open the one application form with a journey and services pre-selected. */
export function applyLink({ journey, support, women }: { journey?: Journey; support?: string[]; women?: boolean } = {}) {
  const q = new URLSearchParams();
  if (journey) q.set("journey", journey);
  if (support?.length) q.set("support", support.join(","));
  if (women) q.set("women", "1");
  const s = q.toString();
  return s ? `${APPLY}?${s}` : APPLY;
}
export const partnerLink = (type: PartnerType) => `${PARTNER}?partner=${type}`;

export const JOIN = applyLink({ journey: "BUSINESS", support: ["marketplace"] });

export const HERO = {
  eyebrow: "Empowering micro businesses",
  title: ["Small Businesses.", "Big Possibilities."] as const,
  body: "Start, grow and scale your business with affordable packaging, branding, promotion, export assistance and access to new customers — all in one place.",
  primary: "Join Marketplace",
  secondary: "Explore Businesses",
  benefits: [
    { key: "affordable", label: ["Affordable", "Services"] },
    { key: "growth", label: ["Business", "Growth"] },
    { key: "market", label: ["Market", "Access"] },
    { key: "women", label: ["Women", "Empowerment"] },
  ] as const,
  card: { title: ["Your Dream.", "Our Helping Hand."] as const, link: "See Helping Hand" },
  photoNote: "Licensed photograph — not a Zolo Marketplace seller.",
};

export const SERVICE_CARDS = [
  {
    key: "sell", tint: "green", title: ["Sell on", "Zolo"] as const,
    text: "Showcase your products and connect with new customers.",
    bullets: ["Create your business storefront.", "List and manage products.", "Reach new customers.", "Receive customer enquiries."],
    note: "Storefronts are set up with a Zolo coordinator after your business is verified.",
    cta: "Start Selling", to: JOIN, button: "primary",
  },
  {
    key: "grow", tint: "orange", title: ["Grow Your", "Business"] as const,
    text: "Get affordable professional services to build your brand.",
    bullets: ["Custom packaging solutions.", "Professional branding.", "Digital marketing support.", "Export assistance."],
    cta: "Explore Services", to: "#solutions", button: "outlineOrange",
  },
  {
    key: "help", tint: "green", title: ["Helping", "Hand"] as const,
    text: "Access resources and support to turn your business idea into reality.",
    bullets: ["Crowdfunding opportunities.", "Business mentorship.", "Access to relevant resources.", "Women entrepreneur support."],
    note: "Funding is never guaranteed; no money is collected on this website.",
    cta: "Apply for Support", to: applyLink({ journey: "SUPPORT" }), button: "green",
  },
] as const;

export type Availability = "live" | "partial" | "planned";
export const SOLUTIONS_HEAD = {
  eyebrow: "One platform. Four solutions.",
  title: "Everything Your Business Needs to Grow",
  body: "Four ways Zolo helps a small business grow. Each card says honestly whether the service is available today.",
};
export const SOLUTIONS = [
  {
    key: "branding", title: "Branding", text: "Give your business a name, a look and labels customers remember.",
    bullets: ["Logo design", "Brand identity", "Product labels", "Brand consultation"],
    availability: "live" as Availability, status: "Available through AdSens by Zolo",
    cta: "Explore Branding", to: "/adsens#services",
  },
  {
    key: "packaging", title: "Packaging", text: "Packaging that protects your product and looks ready for the shelf.",
    bullets: ["Affordable custom packaging", "Low MOQ options where available", "Sustainable packaging", "Packaging design assistance"],
    availability: "live" as Availability, status: "Available in the Zolo catalogue",
    cta: "Browse Packaging", to: "/products",
  },
  {
    key: "promotion", title: "Promotion", text: "Help more people find, trust and buy what you make.",
    bullets: ["Social media marketing", "Product photography (on request)", "Digital advertising", "Marketplace visibility"],
    availability: "partial" as Availability, status: "Through AdSens by Zolo · photography on request",
    cta: "Explore Promotion", to: "/adsens",
  },
  {
    key: "export", title: "Export", text: "Find out what selling beyond India would take for your product.",
    bullets: ["Export readiness guidance", "Packaging compliance assistance", "Market access support", "Logistics coordination"],
    availability: "planned" as Availability, status: "Guidance only — no export approval or buyers promised",
    cta: "Ask About Export", to: applyLink({ journey: "BUSINESS", support: ["export"] }),
  },
] as const;

export const IMPACT = {
  title: "Empowering Businesses. Creating Opportunities.",
  body: "Live figures from the Zolo Marketplace — counted, never estimated.",
  labels: {
    registeredBusinesses: "Registered businesses",
    womenLed: "Women entrepreneurs",
    productsListed: "Products listed",
    businessesSupported: "Businesses supported",
  },
  definitions: "Registered businesses and products are verified listings live on the Marketplace. Women entrepreneurs are listed businesses that declared themselves women-led. Businesses supported are applicants who reached a support plan.",
  empty: "We are onboarding our first businesses. These figures go live as each business is verified and listed.",
  error: "Live figures are unavailable right now.",
  cta: "Join Marketplace",
};

export const HOW = {
  eyebrow: "How it works",
  title: "From Sign-up to Sales in Five Steps",
  body: "One application, one coordinator and the services your business actually needs.",
  steps: [
    { n: "01", title: "Register Your Business", text: "Create a business profile and provide basic details." },
    { n: "02", title: "Create Your Store", text: "Add products and establish your marketplace presence." },
    { n: "03", title: "Access Zolo Services", text: "Select affordable packaging, branding, promotion or export assistance." },
    { n: "04", title: "Connect with Customers", text: "Showcase products and receive customer enquiries." },
    { n: "05", title: "Grow Your Business", text: "Track your progress and access further support." },
  ],
};

export const DISCOVER = {
  eyebrow: "Support local. Shop small.",
  title: "Discover Emerging Businesses",
  body: "Every business here applied to Zolo, agreed to be listed and was checked by our team.",
  searchLabel: "Search businesses and products",
  searchPlaceholder: "Search pickles, candles, block prints…",
  allCategories: "All",
  location: "Location",
  anyLocation: "All locations",
  verified: "Verified only",
  women: "Women-led",
  viewStore: "View Store",
  products: "Explore Products",
  emptyTitle: "No businesses are listed yet.",
  emptyBody: "A business appears here only after Zolo verifies it and its owner agrees to be listed. Yours could be one of the first.",
  noMatchTitle: "No businesses match these filters.",
  noMatchBody: "Try another category or location, or clear the filters.",
  clear: "Clear filters",
  loadMore: "Show more businesses",
  error: "We couldn't load businesses right now.",
};

export const WOMEN = {
  eyebrow: "Empowering women entrepreneurs",
  title: "Her Business. Her Future.",
  body: "Zolo helps women entrepreneurs and home-based businesses access affordable professional services, digital storefronts, business resources and growth opportunities.",
  points: ["Home-based business support", "Affordable business services", "Digital storefront assistance", "Mentorship and guidance", "Access to eligible funding opportunities"],
  cta: "Join the Women Entrepreneur Program",
  note: "Open to every woman-led business. Zolo is not affiliated with any government scheme, and funding is never guaranteed.",
};

export const HELPING_HAND = {
  eyebrow: "Helping Hand initiative",
  title: "Your Dream. Our Helping Hand.",
  body: "Some businesses need more than services to begin. Helping Hand connects them with mentors, resources and sponsors who have expressed interest — one verified request at a time.",
  options: [
    { key: "support", title: "Request Business Support", text: "Ask for guidance, mentorship, equipment, materials or training.", cta: "Request Support", to: applyLink({ journey: "SUPPORT", support: ["guidance"] }) },
    { key: "funding", title: "Explore Funding Opportunities", text: "Register your interest. A coordinator helps you prepare a clear request and shares verified requests with sponsors.", cta: "Register Interest", to: applyLink({ journey: "SUPPORT", support: ["funding"] }) },
    { key: "resources", title: "Access Business Resources", text: "Practical guides on starting, branding, packaging, selling and exporting.", cta: "See Resources", to: "#resources" },
  ],
  notFunding: "Crowdfunding is not live. Zolo does not collect donations or investments, show funding totals or promise returns on this website.",
  partner: "Can you mentor, sponsor or supply a small business?",
  partnerCta: "Become a Support Partner",
};

/** Default resource topics. A CMS block whose key is `marketplace-resource-<key>`
 *  overrides a topic (title / body; a body line `Link: /path` sets the link);
 *  any other `marketplace-resource-*` block is added after these. */
export const RESOURCES = {
  eyebrow: "Business resources",
  title: "Guides for Every Stage",
  body: "Managed by the Zolo team. A guide shows a link once it is published.",
  pending: "Guide in preparation",
  read: "Read guide",
  topics: [
    { key: "start", title: "How to start a micro business", body: "Turning a skill into something you can sell: pricing, first customers and simple accounts." },
    { key: "branding-packaging", title: "Branding and packaging guides", body: "Names, logos, labels and packaging that suit your product and budget." },
    { key: "digital-marketing", title: "Digital marketing resources", body: "Getting found on social media, search and marketplaces." },
    { key: "government-schemes", title: "Government scheme information", body: "Where to find official information on schemes for small businesses. Zolo is not affiliated with any scheme." },
    { key: "registration", title: "Business registration guidance", body: "Which registrations a small business usually needs, and when." },
    { key: "export", title: "Export readiness resources", body: "What exporting involves before you take the first step." },
  ],
};

export const FINAL = {
  eyebrow: "Your business journey starts here",
  title: ["Start Small.", "Dream Big.", "Grow with Zolo."] as const,
  body: "Join a community of emerging businesses and access everything you need to build your next success story.",
  primary: "Join Zolo Marketplace",
  secondary: "Talk to Our Team",
};

export const CATEGORY_LABEL: Record<string, string> = {
  handmade: "Handmade Products",
  homemade_food: "Homemade Food",
  fashion_accessories: "Fashion and Accessories",
  beauty_personal_care: "Beauty and Personal Care",
  home_decor: "Home Decor",
  arts_crafts: "Arts and Crafts",
  sustainable: "Sustainable Products",
  local_manufacturing: "Local Manufacturing",
  other: "Other",
};
/** The brief's discovery categories, in order (the last two exist for applicants but are not filter chips). */
export const DISCOVER_CATEGORIES = ["handmade", "homemade_food", "fashion_accessories", "beauty_personal_care", "home_decor", "arts_crafts", "sustainable"];

export const PARTNERS = {
  eyebrow: "Partner with Zolo Marketplace",
  title: "Help small businesses grow.",
  body: "The Marketplace works when people with skills, tools and markets share them. Here is how each kind of partner can help.",
  types: [
    { key: "MENTOR", name: "Mentors", how: "Guide a new business owner through pricing, selling and first customers." },
    { key: "MANUFACTURER", name: "Manufacturers", how: "Offer small production runs and fair terms to new businesses." },
    { key: "DESIGNER", name: "Designers", how: "Create names, logos, labels and packaging artwork." },
    { key: "NGO", name: "NGOs", how: "Bring the Marketplace to the communities you already work with." },
    { key: "TRAINING_INSTITUTION", name: "Training institutions", how: "Teach business, finance and digital skills." },
    { key: "CORPORATE_SPONSOR", name: "Corporate sponsors", how: "Fund starter support or verified requirements through CSR." },
    { key: "RESOURCE_PROVIDER", name: "Resource providers", how: "Supply machines, tools or raw materials to verified businesses." },
    { key: "EXPORT_PARTNER", name: "Export partners", how: "Assess export readiness and open routes to buyers." },
  ] as { key: PartnerType; name: string; how: string }[],
  disclaimer: "Zolo Marketplace is not affiliated with any government scheme, NGO or company unless a partnership has been verified and announced on this site.",
  formTitle: "Partnership enquiry",
  formIntro: "Tell us who you are and how you would like to help. A Zolo coordinator replies by email.",
  cta: "Become a Partner",
};
