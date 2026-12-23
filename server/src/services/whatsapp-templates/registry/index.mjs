// The single registry of Zolo WhatsApp templates. Definitions live in code
// (reviewed like code); Meta approval state lives in the database once
// templates are synced. Order here is the order of the preview report.

import commerce from "./commerce.mjs";
import customPackaging from "./custom-packaging.mjs";
import marketplace from "./marketplace.mjs";
import planned from "./planned-modules.mjs";
import rewards from "./rewards.mjs";
import { DRAFT, READY } from "./shared.mjs";

export { DRAFT, READY };

export const MODULE_LABELS = Object.freeze({
  ecommerce: "E-commerce",
  custom_packaging: "Custom packaging",
  zolo_rewards: "Zolo Rewards",
  marketplace: "Marketplace",
  branding: "Branding",
  digital_marketing: "Digital marketing",
  export: "Export",
  design_3d: "3D packaging design",
  support: "Customer support",
  marketing: "Marketing",
});

export const TEMPLATES = Object.freeze([...commerce, ...customPackaging, ...rewards, ...marketplace, ...planned].map((t) => Object.freeze(t)));

const byKey = new Map(TEMPLATES.map((t) => [t.key, t]));
const byName = new Map(TEMPLATES.map((t) => [t.name, t]));

export const templateByKey = (key) => byKey.get(key) ?? null;
export const templateByName = (name) => byName.get(name) ?? null;
export const readyTemplates = () => TEMPLATES.filter((t) => t.status === READY);
