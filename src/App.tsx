import { useState, useEffect, useMemo, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { BrowserRouter, Routes, Route, Link, NavLink, useLocation, useSearchParams, useNavigate, useParams, Navigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  Heart,
  User,
  Menu,
  X,
  Truck,
  MessageCircle,
  Mail,
  Phone,
  Quote,
  ShoppingCart,
  Store,
  ChevronDown,
} from "lucide-react";
import type { Product } from "./data/products";
import logoImg from "../images/logo.jpg";
import { ToastProvider } from "./components/ui/Toast";
import AdSens from "./pages/AdSens";
import Marketplace from "./pages/Marketplace";
import MarketplaceApply from "./pages/MarketplaceApply";
import MarketplaceBusiness from "./pages/MarketplaceBusiness";
import MarketplacePartner from "./pages/MarketplacePartner";
import { AuthProvider, useAuthSession } from "./components/auth/AuthContext";
import * as authService from "./lib/auth/service";
import { homeRouteForRole, type UserRole } from "./lib/auth/types";
import { useCart as useServerCart } from "./lib/cart-store";

// ---------- Types ----------
export type CartLine = {
  productId: string;
  name: string;
  image: string;
  emoji: string;
  accent: string;
  price: number;
  color: string;
  size: string;
  material: string;
  quantity: number;
};

export type WishlistItem = { productId: string };

export type AuthState = {
  loggedIn: boolean;
  /** `avatar` = initials fallback; `avatarUrl` = the uploaded profile photo. */
  user?: { name: string; email: string; avatar: string; avatarUrl?: string | null };
};

// ---------- Contexts ----------
const CartCtx = createContext<{
  lines: CartLine[];
  add: (line: CartLine) => void;
  remove: (key: string) => void;
  updateQty: (key: string, qty: number) => void;
  clear: () => void;
  total: number;
  count: number;
}>({} as any);
export const useCart = () => useContext(CartCtx);
export const lineKey = (l: CartLine) => `${l.productId}|${l.color}|${l.size}|${l.material}`;

const WishCtx = createContext<{
  items: WishlistItem[];
  toggle: (id: string) => void;
  has: (id: string) => boolean;
}>({ items: [], toggle: () => {}, has: () => false });
export const useWishlist = () => useContext(WishCtx);

const AuthCtx = createContext<{
  auth: AuthState;
  login: (email: string, password?: string) => Promise<void>;
  logout: () => void;
  register: (name: string, email: string, password?: string) => Promise<void>;
}>({ auth: { loggedIn: false }, login: async () => {}, logout: () => {}, register: async () => {} });
export const useAuth = () => useContext(AuthCtx);

// ---------- Top Bar ----------
function TopBar() {
  return (
    <div className="bg-zolo-navy text-xs text-white">
      <div className="shell flex min-h-9 items-center justify-between gap-4">
        {/* Announcement bar: the live "Announcement Bar" campaign (Admin →
            Marketing → Campaigns). With no live campaign the standing shipping
            note shows instead (threshold = FREE_SHIP_THRESHOLD_MINOR in
            server/src/lib/commerce.mjs) — hidden on small phones. */}
        <div className="min-w-0 flex-1">
          <AnnouncementCampaign
            fallback={
              <span className="hidden items-center gap-1.5 truncate sm:flex">
                <Truck className="h-3.5 w-3.5 shrink-0 text-zolo-orange" aria-hidden /> Free shipping on orders of ₹1,000 or more
              </span>
            }
          />
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <a href="tel:+919582712626" className="flex min-h-9 items-center gap-1.5 px-1.5 hover:text-zolo-orange">
            <Phone className="h-3.5 w-3.5" aria-hidden /> <span>+91 95827 12626</span>
          </a>
          <span className="hidden text-white/30 sm:inline" aria-hidden>|</span>
          <Link to="/order-tracking" className="flex min-h-9 items-center gap-1.5 px-1.5 hover:text-zolo-orange">
            <Truck className="h-3.5 w-3.5 sm:hidden" aria-hidden /> Track Order
          </Link>
        </div>
      </div>
    </div>
  );
}

// ---------- Navbar ----------
/** Main navigation. "About Us" has no page of its own yet, so it opens
    Contact and is never marked active (Contact owns that state). */
const NAV_LINKS: { to: string; label: string; end?: boolean; /** false = plain link, never marked current */ activeMatch?: boolean }[] = [
  { to: "/", label: "Home", end: true },
  { to: "/products", label: "Products" },
  { to: "/rfq", label: "Custom Packaging" },
  { to: "/adsens", label: "Services" },
  { to: "/zolo-rewards", label: "Zolo Rewards" },
  { to: "/marketplace", label: "Marketplace" },
  { to: "/contact", label: "About Us", activeMatch: false },
  { to: "/contact", label: "Contact" },
];

function Navbar() {
  const { items } = useWishlist();
  const { auth } = useAuth();
  // Real server-backed cart (lib/cart-store), NOT the legacy CartCtx below.
  // Summing quantities means the badge shows total units, matching the cart page.
  const cartLines = useServerCart();
  const cartCount = cartLines.reduce((n, l) => n + (l.quantity ?? 0), 0);
  const [open, setOpen] = useState(false);
  const [searchVal, setSearchVal] = useState("");
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [sellerMenu, setSellerMenu] = useState(false);
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const searchParam = searchParams.get("search") || "";
  const { pathname } = useLocation();

  useEffect(() => { setSearchVal(searchParam); }, [searchParam]);
  // Route change closes the drawer; lock page scroll while it is open.
  useEffect(() => { setOpen(false); setShowMobileSearch(false); }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowMobileSearch(false);
    setOpen(false);
    if (searchVal.trim()) nav(`/products?search=${encodeURIComponent(searchVal.trim())}`);
    else nav("/products");
  };

  // 44px targets on touch screens (WCAG 2.5.8 / Apple HIG), 40px from `sm`.
  const iconBtn = "relative flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-md text-zolo-ink-2 transition-colors hover:bg-zolo-surface hover:text-zolo-ink";
  const badge = "absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-zolo-orange-dark px-1 text-[10px] font-bold tabular-nums text-white";
  const searchField = (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zolo-muted" aria-hidden />
      <input type="search" value={searchVal} onChange={(e) => setSearchVal(e.target.value)} placeholder="Search boxes, bags, labels, tape…" aria-label="Search products" className="h-10 w-full rounded-md border border-zolo-border bg-zolo-bg pl-9 pr-3 text-sm text-zolo-ink placeholder:text-zolo-muted focus:border-zolo-orange-dark focus:bg-white focus:outline-none focus:ring-2 focus:ring-zolo-orange/25" />
    </div>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-zolo-border bg-white">
      <div className="shell flex h-16 items-center gap-3 lg:gap-6">
        {showMobileSearch ? (
          <form onSubmit={handleSearchSubmit} role="search" className="flex flex-1 items-center gap-2">
            <div className="flex-1">{searchField}</div>
            <button type="button" onClick={() => { setShowMobileSearch(false); setSearchVal(""); }} aria-label="Close search" className={iconBtn}><X className="h-5 w-5" /></button>
          </form>
        ) : (
          <>
            <Link to="/" className="flex min-h-11 shrink-0 items-center gap-2 sm:min-h-0" aria-label="Zolo Packing home">
              <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-md bg-white sm:h-10 sm:w-10">
                <img src={logoImg} alt="" width={40} height={40} className="h-full w-full object-cover" />
              </span>
              <span className="leading-none">
                <span className="block font-display text-base font-extrabold tracking-tight text-zolo-ink sm:text-lg">Zolo<span className="text-zolo-orange-dark"> Packing</span></span>
                <span className="mt-0.5 hidden text-[9px] font-semibold uppercase tracking-[0.18em] text-zolo-muted sm:block">Premium Packaging</span>
              </span>
            </Link>

            <form onSubmit={handleSearchSubmit} role="search" className="hidden max-w-2xl flex-1 md:block">{searchField}</form>

            <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
              <Link to="/rfq" className="btn btn-primary btn-sm hidden rounded-md lg:inline-flex"><Quote className="h-4 w-4" aria-hidden /> Bulk / Custom Quote</Link>
              <button onClick={() => setShowMobileSearch(true)} aria-label="Search" className={`${iconBtn} md:hidden`}><Search className="h-5 w-5" /></button>
              <Link to="/account/dashboard" aria-label={auth.loggedIn ? "My account" : "Sign in or register"} className={`${iconBtn} hidden sm:flex lg:w-auto lg:gap-2 lg:px-2`}>
                {auth.loggedIn ? (
                  auth.user?.avatarUrl
                    ? <img src={auth.user.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
                    : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zolo-navy text-xs font-bold text-white">{auth.user?.avatar}</span>
                ) : <User className="h-5 w-5" />}
                <span className="hidden text-sm font-semibold text-zolo-ink lg:inline">{auth.loggedIn ? "Account" : "Sign in"}</span>
              </Link>
              <Link to="/account/dashboard" aria-label={items.length > 0 ? `Wishlist, ${items.length} item${items.length === 1 ? "" : "s"}` : "Wishlist"} className={`${iconBtn} hidden sm:flex`}>
                <Heart className="h-5 w-5" />
                {items.length > 0 && <span className={badge}>{items.length}</span>}
              </Link>
              {/* Cart — count comes from the real server-backed cart store, so
                  it stays in sync across listing, detail, cart page and header. */}
              <Link to="/cart" aria-label={cartCount > 0 ? `Cart, ${cartCount} item${cartCount === 1 ? "" : "s"}` : "Cart, empty"} className={iconBtn}>
                <ShoppingCart className="h-5 w-5" />
                {cartCount > 0 && <span className={badge}>{cartCount > 99 ? "99+" : cartCount}</span>}
              </Link>
              <button onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} className={`${iconBtn} lg:hidden`}><Menu className="h-5 w-5" /></button>
            </div>
          </>
        )}
      </div>

      {/* Row 2 (1024px+): the eight main links, active page underlined in
          orange, and the supplier menu on the right. */}
      <div className="hidden border-t border-zolo-border lg:block">
        <div className="shell flex h-11 items-center justify-between gap-4">
          <nav className="flex items-center" aria-label="Main">
            {NAV_LINKS.map((l) => l.activeMatch === false ? (
              <Link key={l.label} to={l.to} className="relative flex h-11 items-center whitespace-nowrap px-3 text-sm font-semibold text-zolo-ink-2 transition-colors hover:text-zolo-ink">{l.label}</Link>
            ) : (
              <NavLink
                key={l.label}
                to={l.to}
                end={l.end}
                className={({ isActive }) => `relative flex h-11 items-center whitespace-nowrap px-3 text-sm font-semibold transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full ${isActive ? "text-zolo-ink after:bg-zolo-orange" : "text-zolo-ink-2 after:bg-transparent hover:text-zolo-ink"}`}
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="relative">
            <button onClick={() => setSellerMenu((v) => !v)} onBlur={() => setTimeout(() => setSellerMenu(false), 150)} aria-haspopup="true" aria-expanded={sellerMenu} className="flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-zolo-ink-2 hover:bg-zolo-surface hover:text-zolo-ink">
              <Store className="h-4 w-4" aria-hidden /> Sell on Zolo <ChevronDown className={`h-3.5 w-3.5 transition-transform ${sellerMenu ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {sellerMenu && (
              <div className="absolute right-0 z-50 mt-1 w-60 rounded-lg border border-zolo-border bg-white p-1.5 shadow-lg">
                <Link to="/seller/login" onMouseDown={(e) => e.preventDefault()} onClick={() => setSellerMenu(false)} className="flex items-start gap-3 rounded-md px-3 py-2.5 hover:bg-zolo-soft">
                  <User className="mt-0.5 h-4 w-4 shrink-0 text-zolo-orange-dark" aria-hidden />
                  <span><span className="block text-sm font-bold text-zolo-ink">Seller Login</span><span className="block text-xs text-zolo-ink-2">Access your supplier dashboard</span></span>
                </Link>
                <Link to="/seller/login?tab=register" onMouseDown={(e) => e.preventDefault()} onClick={() => setSellerMenu(false)} className="flex items-start gap-3 rounded-md px-3 py-2.5 hover:bg-zolo-soft">
                  <Store className="mt-0.5 h-4 w-4 shrink-0 text-zolo-orange-dark" aria-hidden />
                  <span><span className="block text-sm font-bold text-zolo-ink">Become a Supplier</span><span className="block text-xs text-zolo-ink-2">Register your business to sell</span></span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile navigation drawer. PORTALLED TO document.body ON PURPOSE: the
          sticky <header> would otherwise become the containing block for the
          fixed panel and it would open only as tall as the header. */}
      {createPortal(
      <AnimatePresence>
        {open && (
          <>
            <motion.button type="button" aria-label="Close menu" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-zolo-navy/50 lg:hidden" />
            <motion.aside
              role="dialog" aria-modal="true" aria-label="Menu"
              initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "tween", duration: 0.22, ease: "easeOut" }}
              className="fixed inset-y-0 right-0 z-50 flex w-[86vw] max-w-sm flex-col bg-white shadow-2xl lg:hidden"
            >
              <div className="flex h-16 items-center justify-between border-b border-zolo-border px-4">
                <span className="font-display text-base font-extrabold text-zolo-ink">Zolo<span className="text-zolo-orange-dark"> Packing</span></span>
                <button onClick={() => setOpen(false)} aria-label="Close menu" className={iconBtn}><X className="h-5 w-5" /></button>
              </div>
              <div className="flex-1 overflow-y-auto px-4 py-4">
                <form onSubmit={handleSearchSubmit} role="search">{searchField}</form>
                <nav className="mt-4 space-y-0.5" aria-label="Mobile">
                  {NAV_LINKS.map((l) => l.activeMatch === false ? (
                    <Link key={l.label} to={l.to} onClick={() => setOpen(false)} className="block rounded-md border-l-[3px] border-transparent px-3 py-2.5 text-[15px] font-semibold text-zolo-ink-2 hover:bg-zolo-surface">{l.label}</Link>
                  ) : (
                    <NavLink
                      key={l.label}
                      to={l.to}
                      end={l.end}
                      onClick={() => setOpen(false)}
                      className={({ isActive }) => `block rounded-md border-l-[3px] px-3 py-2.5 text-[15px] font-semibold ${isActive ? "border-zolo-orange bg-zolo-soft text-zolo-ink" : "border-transparent text-zolo-ink-2 hover:bg-zolo-surface"}`}
                    >
                      {l.label}
                    </NavLink>
                  ))}
                </nav>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Link to="/rfq" onClick={() => setOpen(false)} className="btn btn-primary rounded-md"><Quote className="h-4 w-4" aria-hidden /> Get Quote</Link>
                  <Link to="/cart" onClick={() => setOpen(false)} className="btn btn-outline rounded-md"><ShoppingCart className="h-4 w-4" aria-hidden /> Cart{cartCount > 0 ? ` (${cartCount})` : ""}</Link>
                </div>
                <div className="mt-5 border-t border-zolo-border pt-4">
                  <div className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-zolo-muted">Account</div>
                  <Link to="/account/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold text-zolo-ink hover:bg-zolo-surface"><User className="h-4 w-4 text-zolo-orange-dark" aria-hidden /> {auth.loggedIn ? "My account" : "Sign in / Register"}</Link>
                  <Link to="/account/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold text-zolo-ink hover:bg-zolo-surface"><Heart className="h-4 w-4 text-zolo-orange-dark" aria-hidden /> Wishlist{items.length > 0 ? ` (${items.length})` : ""}</Link>
                  <Link to="/order-tracking" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold text-zolo-ink hover:bg-zolo-surface"><Truck className="h-4 w-4 text-zolo-orange-dark" aria-hidden /> Track order</Link>
                </div>
                <div className="mt-3 border-t border-zolo-border pt-4">
                  <div className="mb-1 text-xs font-bold uppercase tracking-[0.14em] text-zolo-muted">For suppliers</div>
                  <Link to="/seller/login" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold text-zolo-ink hover:bg-zolo-surface"><User className="h-4 w-4 text-zolo-orange-dark" aria-hidden /> Seller Login</Link>
                  <Link to="/seller/login?tab=register" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-semibold text-zolo-ink hover:bg-zolo-surface"><Store className="h-4 w-4 text-zolo-orange-dark" aria-hidden /> Become a Supplier</Link>
                </div>
                <div className="mt-3 border-t border-zolo-border pt-4 text-sm">
                  <a href="tel:+919582712626" className="flex items-center gap-2 rounded-md px-3 py-2.5 font-semibold text-zolo-ink hover:bg-zolo-surface"><Phone className="h-4 w-4 text-zolo-orange-dark" aria-hidden /> +91 95827 12626</a>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>,
      document.body,
      )}
    </header>
  );
}

// ---------- Footer ----------
/** Only real destinations. There are no privacy/terms pages or social
    profiles yet, so none are linked — add them here when they exist. */
const FOOTER_COLUMNS = [
  { title: "Shop", items: [
    { label: "All Products", to: "/products" },
    { label: "Categories", to: "/categories" },
    { label: "New Arrivals", to: "/products?sort=latest" },
    { label: "Eco Products", to: "/products?search=eco" },
    { label: "Custom Packaging", to: "/rfq" },
  ] },
  { title: "Services", items: [
    { label: "Branding", to: "/adsens#services" },
    { label: "Packaging", to: "/products" },
    { label: "Promotion", to: "/adsens" },
    { label: "Export guidance", to: "/marketplace/apply?journey=BUSINESS&support=export" },
  ] },
  { title: "Company", items: [
    { label: "About Us", to: "/contact" },
    { label: "Zolo Rewards", to: "/zolo-rewards" },
    { label: "Marketplace", to: "/marketplace" },
    { label: "Sell on Zolo", to: "/seller/login?tab=register" },
  ] },
  { title: "Help & Support", items: [
    { label: "Contact us", to: "/contact" },
    { label: "Track order", to: "/order-tracking" },
    { label: "Request a quote", to: "/rfq" },
    { label: "My account", to: "/account/dashboard" },
  ] },
];

function Footer() {
  const whatsapp = `https://wa.me/${WHATSAPP_NUMBER}`;
  return (
    <footer className="bg-zolo-footer text-white">
      <div className="shell py-10">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4 lg:grid-cols-[1.5fr_repeat(4,1fr)]">
          <div className="col-span-2 md:col-span-4 lg:col-span-1">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-md bg-white"><img src={logoImg} alt="" width={36} height={36} className="h-full w-full object-cover" loading="lazy" /></span>
              <span className="font-display text-lg font-extrabold">Zolo<span className="text-zolo-orange"> Packing</span></span>
            </div>
            <p className="max-w-xs text-sm leading-relaxed text-white/70">Packaging, branding and promotion for businesses of every size — boxes, bags, labels, tapes and sustainable options.</p>
            <ul className="mt-4 space-y-1 text-sm">
              <li><a href="tel:+919582712626" className="inline-flex min-h-9 items-center gap-2 text-white/85 hover:text-white"><Phone className="h-4 w-4 text-zolo-orange" aria-hidden /> +91 95827 12626</a></li>
              <li><a href="mailto:contact@zolopacking.com" className="inline-flex min-h-9 items-center gap-2 text-white/85 hover:text-white"><Mail className="h-4 w-4 text-zolo-orange" aria-hidden /> contact@zolopacking.com</a></li>
              <li><a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-2 text-white/85 hover:text-white"><MessageCircle className="h-4 w-4 text-zolo-orange" aria-hidden /> WhatsApp us</a></li>
            </ul>
          </div>
          {FOOTER_COLUMNS.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <h2 className="mb-3 text-sm font-bold text-white">{c.title}</h2>
              <ul className="space-y-1 text-sm">
                {c.items.map((it) => <li key={it.label}><Link to={it.to} className="inline-flex min-h-8 items-center text-white/70 transition-colors hover:text-white">{it.label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-white/10 pt-5 text-xs text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <div>© {new Date().getFullYear()} Zolo Packing. All rights reserved.</div>
        </div>
      </div>
    </footer>
  );
}

// ---------- ScrollToTop ----------
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) { window.scrollTo({ top: 0, behavior: "instant" as any }); return; }
    // Deep link to a section (e.g. /marketplace#discover): the target may not
    // be rendered on the first frame, so retry briefly before giving up.
    let tries = 0;
    let timer = 0;
    const go = () => {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (el) { el.scrollIntoView({ behavior: "instant" as any, block: "start" }); return; }
      if (++tries < 20) timer = window.setTimeout(go, 50);
      else window.scrollTo({ top: 0, behavior: "instant" as any });
    };
    go();
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);
  return null;
}

/** A renamed route: keeps the visitor's query string and #section, so old
    bookmarks and shared links land on the same place under the new name.
    `hash` is only a default for links that did not carry one. */
function Moved({ to, hash: fallbackHash = "" }: { to: string; hash?: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: to, search, hash: hash || fallbackHash }} replace />;
}

/** /helping-hand/apply → /marketplace/apply, keeping the query and defaulting to the support journey. */
function HelpingHandApplyRedirect() {
  const { search } = useLocation();
  const q = new URLSearchParams(search);
  const legacy: Record<string, string> = { START: "IDEA", GROW: "BUSINESS", WASTE_TO_WEALTH: "SUPPORT" };
  const j = q.get("journey");
  q.set("journey", j && legacy[j] ? legacy[j] : j && ["IDEA", "BUSINESS", "SUPPORT"].includes(j) ? j : "SUPPORT");
  return <Navigate to={`/marketplace/apply?${q.toString()}`} replace />;
}

// ---------- WhatsApp ----------
// Sales contact. International format with no "+", spaces or dashes — wa.me
// silently fails on anything else.
const WHATSAPP_NUMBER = "919582712626";
const WHATSAPP_MESSAGE =
  "Hi Zolo Packaging, I'd like to request a quotation.\n\n" +
  "Product: \nQuantity: \nCompany: ";

function WhatsAppButton() {
  // Prefill the chat so the customer lands on a quotation request rather than
  // an empty box, and the sales team gets the fields it always has to ask for.
  // encodeURIComponent keeps the newlines intact as %0A.
  const href = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(WHATSAPP_MESSAGE)}`;

  return (
    <a
      href={href}
      target="_blank"
      // noreferrer defends against reverse-tabnabbing on the opened tab.
      rel="noopener noreferrer"
      className="fixed bottom-6 right-6 z-30 group"
      title="Chat on WhatsApp"
      aria-label="Request a quotation on WhatsApp"
    >
      <div className="relative">
        <div className="h-14 w-14 rounded-full bg-[#25D366] shadow-lg shadow-[#25D366]/40 flex items-center justify-center hover:scale-110 transition-transform">
          {/* WhatsApp's own glyph, not a generic chat bubble — the mark is what
              makes the button recognisable at a glance. */}
          <svg
            viewBox="0 0 24 24"
            className="h-7 w-7"
            fill="currentColor"
            aria-hidden="true"
            focusable="false"
            style={{ color: "#fff" }}
          >
            <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.174.199-.347.223-.644.075-.297-.149-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.71.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884a9.82 9.82 0 016.988 2.896 9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
          </svg>
        </div>
        <div className="absolute -top-12 right-0 hidden group-hover:block">
          <div className="bg-dark-900 text-white text-xs font-semibold px-3 py-2 rounded-lg shadow-lg whitespace-nowrap">
            Get a quotation on WhatsApp
          </div>
        </div>
      </div>
    </a>
  );
}

// ---------- App ----------
export default function App() {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  // SECURITY: start UNAUTHENTICATED, always.
  //
  // This previously read localStorage ("user" + "token") synchronously and
  // returned { loggedIn: true } with NO server verification — so anyone could
  // set those two keys in DevTools and appear logged in (as admin), and a
  // stale entry auto-logged users in on startup. Session state now comes
  // exclusively from AuthProvider, which verifies against the backend; this
  // legacy context is a read-only mirror of that verified state.
  const [auth, setAuth] = useState<AuthState>({ loggedIn: false });

  const add = (line: CartLine) => {
    setLines((prev) => {
      const k = lineKey(line);
      const idx = prev.findIndex((p) => lineKey(p) === k);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + line.quantity };
        return copy;
      }
      return [...prev, line];
    });
  };

  const remove = (key: string) => {
    setLines((p) => p.filter((x) => lineKey(x) !== key));
  };

  const updateQty = (key: string, qty: number) => {
    setLines((p) => p.map((x) => (lineKey(x) === key ? { ...x, quantity: Math.max(1, qty) } : x)));
  };

  const clear = () => {
    setLines([]);
  };

  const total = useMemo(() => lines.reduce((s, l) => s + l.price * l.quantity, 0), [lines]);
  const count = useMemo(() => lines.reduce((s, l) => s + l.quantity, 0), [lines]);

  const toggle = (id: string) => {
    setWishlist((prev) =>
      prev.find((x) => x.productId === id)
        ? prev.filter((x) => x.productId !== id)
        : [...prev, { productId: id }],
    );
  };

  const has = (id: string) => wishlist.some((x) => x.productId === id);

  // Build this context's lightweight user shape (name + avatar initials) from
  // the AuthUser the real backend returns.
  const toNavUser = (u: { email: string; firstName?: string; lastName?: string; role?: UserRole }) => ({
    email: u.email,
    name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email,
    avatar: (u.firstName?.[0] ?? u.email[0]).toUpperCase() + (u.lastName?.[0] ?? "").toUpperCase(),
    role: u.role ?? ("buyer" as const),
  });

  const login = async (email: string, password?: string) => {
    // Real backend auth (bcrypt-hashed, JWT session on :5001). Routes admin →
    // /admin, buyer → /account.
    const authUser = await authService.login({ identifier: email, password: password || "", rememberMe: false });
    const user = toNavUser(authUser);
    localStorage.setItem("user", JSON.stringify(user));
    setAuth({ loggedIn: true, user });
    window.location.assign(homeRouteForRole(user.role));
  };

  const register = async (name: string, email: string, password?: string) => {
    // Real backend registration — new sign-ups are buyers and persist server-side.
    const authUser = await authService.register({ fullName: name, email, phone: "", password: password || "" });
    const user = toNavUser(authUser);
    localStorage.setItem("user", JSON.stringify(user));
    setAuth({ loggedIn: true, user });
    setLines([]);
    setWishlist([]);
    window.location.assign(homeRouteForRole("buyer"));
  };

  const logout = () => {
    void authService.logout(); // best-effort server-side revocation + token clear
    localStorage.removeItem("user");
    localStorage.removeItem("token");
    setAuth({ loggedIn: false });
    setLines([]);
    setWishlist([]);
  };

  return (
    <AuthCtx.Provider value={{ auth, login, logout, register }}>
      <CartCtx.Provider value={{ lines, add, remove, updateQty, clear, total, count }}>
        <WishCtx.Provider value={{ items: wishlist, toggle, has }}>
          <ToastProvider>
            <BrowserRouter>
              <AuthProvider>
                <LegacyAuthBridge onChange={setAuth} />
                <ScrollToTop />
                <Shell />
              </AuthProvider>
            </BrowserRouter>
          </ToastProvider>
        </WishCtx.Provider>
      </CartCtx.Provider>
    </AuthCtx.Provider>
  );
}

/**
 * Mirrors the VERIFIED session from AuthProvider into the legacy AuthCtx that
 * the navbar still reads. One authoritative source (the backend-validated
 * session); this component only copies it down. Renders nothing.
 */
function LegacyAuthBridge({ onChange }: { onChange: (s: AuthState) => void }) {
  const { user, authReady } = useAuthSession();
  useEffect(() => {
    if (!authReady) return; // never claim a session before verification finishes
    onChange(
      user
        // NOTE: role is deliberately NOT mirrored here. This context feeds
        // presentation only (avatar/'"'"'signed in'"'"' chrome); every authorization
        // decision reads the verified session via useAuthSession().
        ? { loggedIn: true, user: { name: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email, email: user.email, avatar: (user.firstName?.[0] ?? user.email[0] ?? "U").toUpperCase(), avatarUrl: user.avatarUrl ?? null } }
        : { loggedIn: false },
    );
  }, [user, authReady, onChange]);
  return null;
}

/** /category/boxes[/gift-boxes] → /products?category=boxes[&subcategory=gift-boxes] */
function CategoryRedirect() {
  const { slug = "", sub } = useParams();
  const q = new URLSearchParams({ category: slug });
  if (sub) q.set("subcategory", sub);
  return <Navigate to={`/products?${q.toString()}`} replace />;
}

function Shell() {
  const loc = useLocation();
  // The admin dashboard ships its own layout (sidebar + topbar), no storefront chrome.
  // Guarded so only ADMIN users can reach it; buyers are redirected to /account.
  if (loc.pathname.startsWith("/admin")) {
    return (
      <AdminGuard>
        <AdminRoutes />
      </AdminGuard>
    );
  }
  // The field-sales portal is mobile-first with its own bottom navigation and
  // no storefront chrome; SalesRoutes carries its own role guard.
  if (loc.pathname.startsWith("/sales")) {
    return <SalesRoutes />;
  }
  // Waste collection partners: same mobile-first pattern, own role guard.
  if (loc.pathname.startsWith("/collector")) {
    return <CollectorRoutes />;
  }
  // The buyer self-service dashboard ships its own layout too. Guarded: an
  // unauthenticated visitor previously reached /account/* directly (orders,
  // addresses, invoices) and only saw empty data because the APIs 401'"'"'d.
  if (loc.pathname.startsWith("/account")) {
    return (
      <BuyerGuard>
        <BuyerRoutes />
      </BuyerGuard>
    );
  }
  // The supplier portal (real JWT auth) ships its own layout and guards.
  if (loc.pathname.startsWith("/seller")) return <SellerRoutes />;
  return (
    <div className="min-h-screen flex flex-col">
      <TopBar />
      <Navbar />
      <AnimatedRoutes />
      <Footer />
      <WhatsAppButton />
    </div>
  );
}

function AnimatedRoutes() {
  const loc = useLocation();
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={loc.pathname}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.3 }}
        className="flex-1"
      >
        <Routes location={loc} key={loc.pathname}>
          <Route path="/" element={<Home />} />
          <Route path="/products" element={<Listing />} />
          <Route path="/product/:slug" element={<Details />} />
          <Route path="/categories" element={<Categories />} />
          {/* SEO paths for category / subcategory pages → the catalog listing filters. */}
          <Route path="/category/:slug" element={<CategoryRedirect />} />
          <Route path="/category/:slug/:sub" element={<CategoryRedirect />} />
          <Route path="/zolo-rewards" element={<EcoRewards />} />
          <Route path="/adsens" element={<AdSens />} />
          <Route path="/marketplace" element={<Marketplace />} />
          <Route path="/marketplace/apply" element={<MarketplaceApply />} />
          <Route path="/marketplace/business/:slug" element={<MarketplaceBusiness />} />
          <Route path="/marketplace/partner" element={<MarketplacePartner />} />
          {/* Renamed routes — old links and bookmarks keep working.
              Eco Rewards → Zolo Rewards; Startup Hand (and Helping Hand before it) → Marketplace. */}
          <Route path="/eco-rewards" element={<Moved to="/zolo-rewards" />} />
          <Route path="/sustainability" element={<Moved to="/zolo-rewards" />} />
          <Route path="/startup-hand" element={<Moved to="/marketplace" />} />
          <Route path="/startup-hand/apply" element={<Moved to="/marketplace/apply" />} />
          <Route path="/helping-hand" element={<Moved to="/marketplace" hash="#helping-hand" />} />
          <Route path="/helping-hand/apply" element={<HelpingHandApplyRedirect />} />
           <Route path="/cart" element={<CartPage />} />
           {/* RFQ: collect many products into one request, then review/send. */}
           <Route path="/rfq" element={<RfqPage />} />
           {/* NOTE: /account/* never reaches this router — Shell() hands those
               paths to BuyerRoutes, where /account/quotations renders the real
               quotations page. A duplicate route here would be dead code. */}
          {/* Multi-step checkout — buyer-guarded, wrapped in the checkout state provider. */}
          <Route
            path="/checkout/*"
            element={
              <BuyerGuard>
                <CheckoutProvider>
                  <Routes>
                    <Route index element={<Navigate to="address" replace />} />
                    <Route path="address" element={<CheckoutAddress />} />
                    <Route path="review" element={<CheckoutReview />} />
                    <Route path="payment" element={<CheckoutPayment />} />
                    <Route path="success/:orderId" element={<CheckoutSuccess />} />
                  </Routes>
                </CheckoutProvider>
              </BuyerGuard>
            }
          />
          {/* Secure payment link (from a payment request). Token-only, no sign-in. */}
          <Route path="/pay/:token" element={<PayPage />} />
          {/* Legacy storefront routes now consolidated into the buyer portal (/account/*). */}
          <Route path="/order-tracking" element={<Navigate to="/account/orders" replace />} />
          <Route path="/dashboard" element={<Navigate to="/account/dashboard" replace />} />
          <Route path="/contact" element={<Contact />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

import { AnnouncementCampaign } from "./components/marketing/campaigns";
import Home from "./pages/Home";
import Listing from "./pages/Listing";
import Details from "./pages/Details";
import Categories from "./pages/Categories";
import EcoRewards from "./pages/EcoRewards";
import CartPage from "./pages/CartPage";
import RfqPage from "./pages/RfqPage";
import Contact from "./pages/Contact";
import AdminRoutes from "./admin/AdminRoutes";
import SalesRoutes from "./sales/SalesRoutes";
import CollectorRoutes from "./collector/CollectorRoutes";
import BuyerRoutes from "./buyer/BuyerRoutes";
import SellerRoutes from "./seller/SellerRoutes";
import { AdminGuard, BuyerGuard } from "./components/auth/RoleGuards";
import { CheckoutProvider } from "./pages/checkout/checkout-context";
import CheckoutAddress from "./pages/checkout/CheckoutAddress";
import CheckoutReview from "./pages/checkout/CheckoutReview";
import CheckoutPayment from "./pages/checkout/CheckoutPayment";
import CheckoutSuccess from "./pages/checkout/CheckoutSuccess";
import PayPage from "./pages/PayPage";

export { TopBar, Navbar, Footer };
export type { Product };
