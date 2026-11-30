export type ShopStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";
export type HideReason = "ABUSE" | "PERSONAL_DATA" | "SPAM" | "OFF_TOPIC";
export type Target = "REVIEW" | "REPLY";

export interface Rules {
  feeBps: number;
  reviewWindowMs: number;
  editWindowMs: number;
  reviewCooldownMs: number;
  refundWindowMs: number;
  maxCommentBytes: number;
  moderationQuorum: number;
}

export interface AppConfig {
  contract: string;
  chainId: number;
  deployBlock: number;
  rpcUrl: string;
  admin: string;
  moderators: string[];
  rules: Rules;
}

export interface Me {
  address: string;
  isAdmin: boolean;
  isModerator: boolean;
  isMerchant: boolean;
  shops: { id: number; status: ShopStatus }[];
  unreadNotifications: number;
}

export interface Product {
  id: number;
  shopId: number;
  name: string;
  priceWei: string;
  active: boolean;
}

export interface Shop {
  id: number;
  owner: string;
  status: ShopStatus;
  name: string;
  category: string;
  city: string;
  createdAt: string;
  reviewCount: number;
  visibleCount: number;
  hiddenCount: number;
  average: number | null;
  description: string;
  logoUrl: string | null;
}

export interface ShopDetail extends Shop {
  products: Product[];
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Review {
  id: number;
  shopId: number;
  shopName: string;
  shopOwner: string;
  purchaseId: number;
  author: string;
  rating: number | null;
  comment: string | null;
  version: number;
  originalRating: number | null;
  originalComment: string | null;
  createdAt: string;
  editedAt: string | null;
  reply: string | null;
  hasReply: boolean;
  repliedAt: string | null;
  hidden: boolean;
  hideReason: HideReason | null;
  hiddenAt: string | null;
  replyHidden: boolean;
  replyHideReason: HideReason | null;
  purchase: { amountWei: string; productName: string; paidAt: string; refunded: boolean };
  txHash: string;
}

export interface ShopStats {
  shopId: number;
  distribution: { stars: number; count: number }[];
  months: { month: string; count: number; average: number | null }[];
  totalReviews: number;
  visibleReviews: number;
  hiddenReviews: number;
  editedReviews: number;
  responseRate: number | null;
  purchases: number;
  refunds: number;
  reviewRate: number | null;
  feePercent: number;
}

export interface MyPurchase {
  id: number;
  shop: { id: number; name: string; status: ShopStatus };
  product: { id: number; name: string };
  amountWei: string;
  feeWei: string;
  paidAt: string;
  refunded: boolean;
  refundedAt: string | null;
  txHash: string;
  review: { id: number; rating: number; comment: string; version: number; hidden: boolean; createdAt: string } | null;
  canReview: boolean;
  reviewDeadline: string;
  cooldownUntil: string | null;
  editableUntil: string | null;
}

export interface MerchantDashboard {
  shops: ShopDetail[];
  sales: {
    id: number;
    shopId: number;
    buyer: string;
    product: string;
    amountWei: string;
    feeWei: string;
    paidAt: string;
    refunded: boolean;
    refundableUntil: string | null;
    review: { id: number; rating: number; hidden: boolean } | null;
  }[];
  toAnswer: Review[];
}

export interface QueueItem {
  reviewId: number;
  target: Target;
  shopId: number;
  shopName: string;
  shopOwner: string;
  author: string;
  rating: number;
  text: string;
  createdAt: string | null;
  hidden: boolean;
  hideReason: HideReason | null;
  votesInRound: number;
  iVoted: boolean;
  proposal: "HIDE" | "RESTORE";
  conflict: boolean;
  reports: { reason: HideReason; note: string; createdAt: string }[];
  reasons: Partial<Record<HideReason, number>>;
}

export interface ModerationDecision {
  reviewId: number;
  target: Target;
  decision: "HIDDEN" | "RESTORED";
  reason: HideReason | null;
  at: string;
  txHash: string;
  voters: string[];
}

export interface Notification {
  id: string;
  kind: string;
  message: string;
  link: string;
  createdAt: string;
  read: boolean;
}

export interface AdminOverview {
  contract: string;
  admin: string;
  moderators: string[];
  accruedFeesWei: string;
  contractBalanceWei: string;
  shops: Partial<Record<ShopStatus, number>>;
  purchases: number;
  reviews: number;
  hiddenReviews: number;
  openReports: number;
}

export interface AuditResult {
  checkedShops: number;
  checkedReviews: number;
  ok: boolean;
  issues: { kind: "SHOP" | "REVIEW"; id: number; field: string; site: unknown; chain: unknown }[];
}
