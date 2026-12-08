// Response shapes of the Zolo API admin routes (apps/api/src/admin). Money is integer paise.

export type Role = 'CUSTOMER' | 'ADMIN' | 'CATALOG_MANAGER' | 'ORDER_MANAGER' | 'SUPPORT';
export type StaffRole = Exclude<Role, 'CUSTOMER'>;
export type Permission =
  | 'dashboard.view'
  | 'orders.view'
  | 'orders.manage'
  | 'catalogue.manage'
  | 'customers.view'
  | 'rfqs.view'
  | 'rfqs.quote'
  | 'staff.manage'
  | 'audit.view';

export type User = { id: string; name: string; email: string | null; phone: string | null; role: Role; accountType: 'PERSONAL' | 'BUSINESS' };
export type Me = { user: User; organisation: unknown; permissions: Permission[]; isStaff: boolean };
export type AuthResponse = { user: User; accessToken: string; refreshToken?: string };
export type Page<T> = { items: T[]; nextCursor: string | null };

export type OrderStatus = 'PENDING_PAYMENT' | 'PAYMENT_FAILED' | 'CONFIRMED' | 'PACKED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'EXPIRED';
export type StaffOrderStatus = 'PACKED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export type Dashboard = {
  generatedAt: string;
  orders?: { byStatus: Partial<Record<OrderStatus, number>>; toPack: number; toShip: number };
  sales30d?: { totalMinor: number; orderCount: number };
  lowStock?: { skuId: string; code: string; label: string; productId: string; productName: string; available: number; moq: number }[];
  rfqs?: { awaitingQuote: number; awaitingBuyer: number };
  customers?: { total: number; newLast30: number; business: number };
};

export type OrderRow = {
  id: string;
  number: string;
  status: OrderStatus;
  totalMinor: number;
  placedAt: string;
  itemCount: number;
  fromQuote: boolean;
  user: { id: string; name: string; accountType: 'PERSONAL' | 'BUSINESS' };
};

export type OrderDetail = {
  id: string;
  number: string;
  status: OrderStatus;
  placedAt: string;
  shippingAddress: { name: string; phone: string; line1: string; line2: string | null; city: string; stateCode: string; pincode: string };
  subtotalMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  shippingMinor: number;
  totalMinor: number;
  items: { id: string; productName: string; skuCode: string; skuLabel: string; quantity: number; unitPriceMinor: number; lineSubtotalMinor: number; gstRateBps: number }[];
  events: { id: string; status: OrderStatus; note: string | null; at: string }[];
  payments: { id: string; provider: string; status: string; amountMinor: number; createdAt: string }[];
  user: { id: string; name: string; email: string | null; phone: string | null; accountType: string; membership: { organisation: { name: string; gstin: string | null } } | null };
  quoteVersion: { version: number; rfq: { id: string; number: string } } | null;
  allowedTransitions: StaffOrderStatus[];
};

export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type ProductRow = {
  id: string;
  slug: string;
  name: string;
  status: ProductStatus;
  image: string | null;
  priceFromMinor: number | null;
  updatedAt: string;
  category: { name: string } | null;
  skuCount: number;
  activeSkuCount: number;
  onHand: number;
  reserved: number;
};

export type Tier = { minQty: number; unitPriceMinor: number };
export type AdminSku = {
  id: string;
  code: string;
  label: string;
  lengthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  ply: number | null;
  gsm: number | null;
  color: string | null;
  moq: number;
  packSize: number;
  basePriceMinor: number;
  gstRateBps: number;
  isActive: boolean;
  tiers: Tier[];
  stock: { id: string; onHand: number; reserved: number; available: number; warehouse: { id: string; code: string; name: string } }[];
};
export type AdminProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  material: string | null;
  status: ProductStatus;
  categoryId: string | null;
  images: string[];
  customizable: boolean;
  priceFromMinor: number | null;
  category: { id: string; slug: string; name: string } | null;
  skus: AdminSku[];
};
export type Warehouse = { id: string; code: string; name: string };
export type CategoryOption = { id: string; slug: string; name: string };

export type RfqStatus = 'SUBMITTED' | 'QUOTED' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED';
export type RfqRow = {
  id: string;
  number: string;
  title: string;
  status: RfqStatus;
  pincode: string;
  createdAt: string;
  user: { name: string };
  organisation: { name: string } | null;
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
  lines: { id: string; skuId: string; skuCode: string; skuLabel: string; productName: string; quantity: number; unitPriceMinor: number; gstRateBps: number; lineSubtotalMinor: number }[];
  subtotalMinor: number;
  gstMinor: number;
  shippingMinor: number;
  totalMinor: number;
};
export type RfqDetail = {
  id: string;
  number: string;
  title: string;
  notes: string;
  status: RfqStatus;
  pincode: string;
  neededBy: string | null;
  declineReason: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string | null; phone: string | null; accountType: string };
  organisation: { id: string; name: string; gstin: string | null } | null;
  lines: { id: string; description: string; quantity: number; skuId: string | null }[];
  currentQuote: QuoteVersion | null;
  previousQuotes: QuoteVersion[];
};
export type SkuOption = {
  id: string;
  code: string;
  label: string;
  moq: number;
  basePriceMinor: number;
  gstRateBps: number;
  available: number;
  product: { name: string; status: ProductStatus };
  tiers: Tier[];
};

export type CustomerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  accountType: 'PERSONAL' | 'BUSINESS';
  isActive: boolean;
  createdAt: string;
  organisation: { name: string; gstin: string | null } | null;
  orderCount: number;
  rfqCount: number;
};
export type CustomerDetail = Omit<CustomerRow, 'organisation' | 'orderCount' | 'rfqCount'> & {
  membership: { role: string; organisation: { name: string; gstin: string | null; stateCode: string | null } } | null;
  addresses: { id: string; name: string; line1: string; city: string; stateCode: string; pincode: string; phone: string }[];
  orders: { id: string; number: string; status: OrderStatus; totalMinor: number; placedAt: string }[];
  rfqs: { id: string; number: string; title: string; status: RfqStatus; createdAt: string }[];
};

export type StaffMember = { id: string; name: string; email: string | null; phone: string | null; role: StaffRole; isActive: boolean; createdAt: string };
export type AuditEntry = { id: string; action: string; entity: string; entityId: string; data: unknown; at: string; actor: { id: string; name: string; role: Role } };
