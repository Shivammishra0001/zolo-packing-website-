// Inline SVG illustrations for the homepage "Our Services" cards — one per
// service, drawn on a shared 160 × 112 canvas in that card's colour family.
// Decorative only (the card's title says what it is), so aria-hidden.
import type { ReactNode } from "react";
import type { ServiceKey } from "./home-content";

interface Palette { soft: string; light: string; main: string; dark: string }

const PALETTE: Record<ServiceKey, Palette> = {
  packaging: { soft: "#FFEDD5", light: "#FDBA74", main: "#FF7900", dark: "#C44F00" },
  printing: { soft: "#DBEAFE", light: "#93C5FD", main: "#3B82F6", dark: "#1D4ED8" },
  design3d: { soft: "#EDE9FE", light: "#C4B5FD", main: "#8B5CF6", dark: "#6D28D9" },
  bulk: { soft: "#D1FAE5", light: "#6EE7B7", main: "#10B981", dark: "#047857" },
  branding: { soft: "#FFE4E6", light: "#FDA4AF", main: "#F43F5E", dark: "#BE123C" },
  identity: { soft: "#E0F2FE", light: "#7DD3FC", main: "#0EA5E9", dark: "#0369A1" },
  promotion: { soft: "#FEF3C7", light: "#FCD34D", main: "#F59E0B", dark: "#B45309" },
  export: { soft: "#CCFBF1", light: "#5EEAD4", main: "#14B8A6", dark: "#0F766E" },
};

const PAPER = "#FFFFFF";
const EDGE = "#E2E8F0";
const LINE = "#CBD5E1";

/** Soft circle + two accent dots + ground shadow, shared by every drawing. */
function Backdrop({ c }: { c: Palette }) {
  return (
    <>
      <circle cx="100" cy="48" r="40" fill={c.soft} />
      <circle cx="30" cy="24" r="5" fill={c.light} opacity="0.6" />
      <circle cx="146" cy="94" r="3.5" fill={c.light} opacity="0.7" />
      <ellipse cx="80" cy="105" rx="48" ry="5" fill="#0F172A" opacity="0.06" />
    </>
  );
}

const Box = ({ c }: { c: Palette }) => (
  <>
    <polygon points="44,50 80,36 70,22 34,36" fill={c.light} />
    <polygon points="80,36 116,50 126,36 90,22" fill={c.light} />
    <polygon points="44,50 80,36 116,50 80,64" fill={c.dark} opacity="0.75" />
    <polygon points="44,50 80,64 80,100 44,86" fill={c.main} />
    <polygon points="80,64 116,50 116,86 80,100" fill={c.dark} />
    <polygon points="51,66 72,74 72,85 51,77" fill={PAPER} opacity="0.92" />
    <line x1="55" y1="72" x2="67" y2="76.5" stroke={c.light} strokeWidth="2" strokeLinecap="round" />
  </>
);

const Printer = ({ c }: { c: Palette }) => (
  <>
    <rect x="58" y="14" width="44" height="30" rx="2" fill={PAPER} stroke={EDGE} strokeWidth="1.5" />
    <rect x="46" y="34" width="68" height="14" rx="4" fill={c.dark} />
    <rect x="34" y="44" width="92" height="34" rx="8" fill={c.main} />
    <circle cx="112" cy="55" r="3.5" fill={PAPER} />
    <circle cx="102" cy="55" r="3.5" fill={c.light} />
    <rect x="50" y="68" width="60" height="5" rx="2.5" fill={c.dark} />
    <rect x="54" y="71" width="52" height="31" rx="2" fill={PAPER} stroke={EDGE} strokeWidth="1.5" />
    <circle cx="67" cy="83" r="6" fill={c.main} />
    <rect x="77" y="79" width="21" height="3" rx="1.5" fill={LINE} />
    <rect x="77" y="85" width="14" height="3" rx="1.5" fill={LINE} />
    <rect x="61" y="94" width="38" height="3" rx="1.5" fill={c.light} />
  </>
);

const Cube = ({ c }: { c: Palette }) => (
  <>
    <polygon points="80,20 112,36 80,52 48,36" fill={c.light} />
    <polygon points="48,36 80,52 80,90 48,74" fill={c.main} />
    <polygon points="80,52 112,36 112,74 80,90" fill={c.dark} />
    <g stroke={c.dark} strokeWidth="1.5" strokeLinecap="round">
      <line x1="38" y1="38" x2="38" y2="76" strokeDasharray="3 3" />
      <line x1="34" y1="38" x2="42" y2="38" />
      <line x1="34" y1="76" x2="42" y2="76" />
      <line x1="48" y1="84" x2="76" y2="98" strokeDasharray="3 3" />
    </g>
    <g transform="rotate(32 128 68)">
      <rect x="124" y="44" width="8" height="34" rx="2" fill={c.light} />
      <rect x="124" y="44" width="8" height="6" rx="2" fill={c.dark} />
      <polygon points="124,78 132,78 128,88" fill="#F5D0A9" />
      <polygon points="126.4,84 129.6,84 128,88" fill="#1F2937" />
    </g>
  </>
);

const Clipboard = ({ c }: { c: Palette }) => (
  <>
    <rect x="40" y="20" width="58" height="80" rx="6" fill={c.main} />
    <rect x="46" y="28" width="46" height="66" rx="3" fill={PAPER} />
    <rect x="58" y="14" width="22" height="12" rx="4" fill={c.dark} />
    <circle cx="69" cy="18" r="2" fill={PAPER} />
    {[40, 53, 66].map((y) => (
      <g key={y}>
        <circle cx="54" cy={y} r="4" fill={c.main} />
        <path d={`M52 ${y} l1.6 1.6 l3 -3.2`} stroke={PAPER} strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="62" y={y - 2} width="24" height="4" rx="2" fill={LINE} />
      </g>
    ))}
    <rect x="52" y="80" width="34" height="5" rx="2.5" fill={c.light} />
    <rect x="104" y="80" width="22" height="20" rx="2" fill={c.light} />
    <rect x="128" y="80" width="22" height="20" rx="2" fill={c.main} />
    <rect x="115" y="60" width="24" height="20" rx="2" fill={c.dark} />
    <rect x="113" y="80" width="4" height="20" fill={PAPER} opacity="0.6" />
    <rect x="137" y="80" width="4" height="20" fill={PAPER} opacity="0.6" />
    <rect x="125" y="60" width="4" height="20" fill={PAPER} opacity="0.5" />
  </>
);

const Swatches = ({ c }: { c: Palette }) => (
  <>
    {[[-22, c.light], [0, c.main], [22, c.dark]].map(([angle, fill]) => (
      <g key={String(angle)} transform={`rotate(${angle} 80 96)`}>
        <rect x="67" y="28" width="26" height="72" rx="6" fill={fill as string} />
        <circle cx="80" cy="42" r="7" fill={PAPER} opacity="0.92" />
      </g>
    ))}
    <circle cx="80" cy="92" r="4" fill={PAPER} stroke={LINE} strokeWidth="1.5" />
    <path d="M128 16 L131 24 L139 27 L131 30 L128 38 L125 30 L117 27 L125 24 Z" fill={c.dark} />
  </>
);

const Screens = ({ c }: { c: Palette }) => (
  <>
    <rect x="22" y="22" width="92" height="66" rx="6" fill={PAPER} stroke={EDGE} strokeWidth="1.5" />
    <path d="M28 22 h80 a6 6 0 0 1 6 6 v7 H22 v-7 a6 6 0 0 1 6 -6 z" fill={c.main} />
    {[30, 37, 44].map((x) => <circle key={x} cx={x} cy="28.5" r="2" fill={PAPER} />)}
    <circle cx="42" cy="54" r="9" fill={c.soft} />
    <circle cx="42" cy="51.5" r="3.5" fill={c.main} />
    <path d="M35.5 59.5 a6.5 5 0 0 1 13 0 z" fill={c.main} />
    <rect x="56" y="48" width="40" height="4" rx="2" fill={LINE} />
    <rect x="56" y="56" width="28" height="4" rx="2" fill={EDGE} />
    <rect x="32" y="70" width="34" height="8" rx="4" fill={c.light} />
    <rect x="104" y="40" width="34" height="60" rx="7" fill={c.dark} />
    <rect x="108" y="46" width="26" height="46" rx="3" fill={PAPER} />
    <circle cx="121" cy="58" r="6" fill={c.main} />
    <circle cx="127.5" cy="53" r="3" fill={c.light} stroke={PAPER} strokeWidth="1" />
    <rect x="113" y="68" width="16" height="3" rx="1.5" fill={LINE} />
    <rect x="115" y="74" width="12" height="3" rx="1.5" fill={EDGE} />
  </>
);

const Megaphone = ({ c }: { c: Palette }) => (
  <>
    <path d="M50 30 C42 24 44 16 50 20 C56 16 58 24 50 30 Z" fill={c.dark} />
    <rect x="58" y="62" width="10" height="24" rx="4" fill={c.dark} />
    <rect x="38" y="44" width="16" height="22" rx="4" fill={c.dark} />
    <polygon points="52,46 98,28 98,84 52,66" fill={c.main} />
    <ellipse cx="98" cy="56" rx="7" ry="28" fill={c.light} />
    <ellipse cx="99" cy="56" rx="4" ry="22" fill={c.dark} opacity="0.35" />
    <path d="M114 44 Q122 56 114 68" stroke={c.main} strokeWidth="4" fill="none" strokeLinecap="round" />
    <path d="M124 36 Q136 56 124 76" stroke={c.light} strokeWidth="4" fill="none" strokeLinecap="round" />
  </>
);

const Globe = ({ c }: { c: Palette }) => (
  <>
    <circle cx="68" cy="60" r="32" fill={c.main} />
    <path d="M50 44 q8 -7 17 -1 q4 7 -4 11 q-7 4 -13 -3 z" fill={c.dark} />
    <path d="M70 66 q11 -5 17 3 q2 11 -9 13 q-8 0 -8 -16 z" fill={c.dark} />
    <path d="M44 66 q5 -2 8 3 q-1 6 -6 5 z" fill={c.dark} />
    <ellipse cx="68" cy="60" rx="14" ry="32" stroke={PAPER} strokeOpacity="0.35" strokeWidth="1.5" fill="none" />
    <line x1="36" y1="60" x2="100" y2="60" stroke={PAPER} strokeOpacity="0.35" strokeWidth="1.5" />
    <path d="M26 98 Q66 4 128 34" stroke={c.dark} strokeWidth="2" strokeDasharray="4 5" fill="none" strokeLinecap="round" />
    <polygon points="124,25 148,30 129,43" fill={c.dark} />
    <polygon points="129,43 148,30 133,37" fill={c.light} />
    <polygon points="122,72 134,78 122,84 110,78" fill={c.light} />
    <polygon points="110,78 122,84 122,98 110,92" fill={c.main} />
    <polygon points="122,84 134,78 134,92 122,98" fill={c.dark} />
  </>
);

const DRAWINGS: Record<ServiceKey, (p: { c: Palette }) => ReactNode> = {
  packaging: Box,
  printing: Printer,
  design3d: Cube,
  bulk: Clipboard,
  branding: Swatches,
  identity: Screens,
  promotion: Megaphone,
  export: Globe,
};

export function ServiceArt({ kind, className }: { kind: ServiceKey; className?: string }) {
  const c = PALETTE[kind];
  const Drawing = DRAWINGS[kind];
  return (
    <svg viewBox="0 0 160 112" className={className} aria-hidden focusable="false" xmlns="http://www.w3.org/2000/svg">
      <Backdrop c={c} />
      <Drawing c={c} />
    </svg>
  );
}
