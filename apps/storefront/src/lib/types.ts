// Response shapes of the Zolo API (apps/api). Money is integer paise.

export type Role = 'CUSTOMER' | 'ADMIN' | 'CATALOG_MANAGER' | 'ORDER_MANAGER' | 'SUPPORT';
export type AccountType = 'PERSONAL' | 'BUSINESS';
export type User = { id: string; name: string; email: string | null; phone: string | null; role: Role; accountType: AccountType };
export type Organisation = { id: string; name: string; gstin: string | null; stateCode: string | null; memberRole: 'OWNER' | 'BUYER' };
/** GET /auth/me */
export type Me = { user: User; organisation: Organisation | null; permissions: string[]; isStaff: boolean };
export type AuthResponse = { user: User; accessToken: string; refreshToken?: string };

export type Category = { slug: string; name: string; productCount: number; children: { slug: string; name: string }[] };

export type ProductListItem = {
  id: string;
  slug: string;
  name: string;
  material: string | null;
  image: string | null;
  customizable: boolean;
  category: { slug: string; name: string } | null;
  priceFromMinor: number | null;
  moqFrom: number | null;
  inStock: boolean;
};

export type ProductPage = { items: ProductListItem[]; total: number; nextCursor: string | null };

export type Sku = {
  id: string;
  code: string;
  label: string;
  dimensionsMm: { length: number; width: number | null; height: number | null } | null;
  ply: number | null;
  gsm: number | null;
  color: string | null;
  moq: number;
  packSize: number;
  basePriceMinor: number;
  gstRateBps: number;
  tiers: { minQty: number; unitPriceMinor: number }[];
  available: number;
};

export type ProductDetail = {
  id: string;
  slug: string;
  name: string;
  description: string;
  material: string | null;
  images: string[];
  customizable: boolean;
  category: { slug: string; name: string } | null;
  priceFromMinor: number | null;
  skus: Sku[];
};

export type CartLine = {
  skuId: string;
  skuCode: string;
  skuLabel: string;
  productId: string;
  productSlug: string;
  productName: string;
  image: string | null;
  quantity: number;
  moq: number;
  packSize: number;
  available: number;
  unitPriceMinor: number;
  gstRateBps: number;
  lineSubtotalMinor: number;
  problem: { code: string; message: string } | null;
};

export type Cart = { lines: CartLine[]; itemCount: number; subtotalMinor: number; canCheckout: boolean };

export type Address = {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  stateCode: string;
  pincode: string;
  isDefault: boolean;
};

export type Quote = {
  address: Address;
  lines: (CartLine & { lineGstMinor: number })[];
  subtotalMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  gstMinor: number;
  shippingMinor: number;
  totalMinor: number;
  deliveryDays: number;
};

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAYMENT_FAILED'
  | 'CONFIRMED'
  | 'PACKED'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'EXPIRED';

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  totalMinor: number;
  placedAt: string;
  itemCount: number;
  items: { productName: string; image: string | null; quantity: number }[];
};

export type Order = {
  id: string;
  number: string;
  status: OrderStatus;
  placedAt: string;
  shippingAddress: Omit<Address, 'id' | 'isDefault'>;
  subtotalMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  shippingMinor: number;
  totalMinor: number;
  reservationExpiresAt: string | null;
  items: {
    id: string;
    productName: string;
    productSlug: string;
    skuLabel: string;
    skuCode: string;
    image: string | null;
    quantity: number;
    unitPriceMinor: number;
    lineSubtotalMinor: number;
    lineGstMinor: number;
  }[];
  events: { id: string; status: OrderStatus; note: string | null; at: string }[];
  paymentSession: { provider: string; providerRef: string; sandbox: boolean; checkoutUrl: string | null } | null;
};

export type AndroidRelease = {
  versionName: string;
  versionCode: number;
  fileUrl: string;
  sizeBytes: number;
  sha256: string;
  minAndroidVersion: string;
  releaseNotes: string;
  publishedAt: string;
} | null;

export type Page<T> = { items: T[]; nextCursor: string | null };

// ───────────── B2B quote requests ─────────────

export type RfqStatus = 'SUBMITTED' | 'QUOTED' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';

export type RfqSummary = {
  id: string;
  number: string;
  title: string;
  status: RfqStatus;
  pincode: string;
  createdAt: string;
  lineCount: number;
  quoteCount: number;
};

export type QuoteVersion = {
  id: string;
  version: number;
  validUntil: string;
  isExpired: boolean;
  note: string;
  createdAt: string;
  order: { id: string; number: string; status: OrderStatus } | null;
  lines: {
    id: string;
    skuId: string;
    skuCode: string;
    skuLabel: string;
    productName: string;
    productSlug: string;
    image: string | null;
    quantity: number;
    unitPriceMinor: number;
    gstRateBps: number;
    lineSubtotalMinor: number;
    lineGstMinor: number;
  }[];
  subtotalMinor: number;
  gstMinor: number;
  shippingMinor: number;
  totalMinor: number;
};

export type Rfq = {
  id: string;
  number: string;
  title: string;
  notes: string;
  status: RfqStatus;
  pincode: string;
  neededBy: string | null;
  declineReason: string | null;
  createdAt: string;
  organisation: { id: string; name: string; gstin: string | null } | null;
  lines: { id: string; description: string; quantity: number; skuId: string | null }[];
  currentQuote: QuoteVersion | null;
  previousQuotes: QuoteVersion[];
};
