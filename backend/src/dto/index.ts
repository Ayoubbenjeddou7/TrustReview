import type { Prisma } from "@prisma/client";

/**
 * Output formats (DTO). Only what the interface needs: amounts as wei strings,
 * dates as ISO strings, addresses in lowercase. Hidden content is NOT returned
 * by the site (it is not amplified) — it stays readable on-chain, and the
 * "Vérifier un avis" page reads it there directly.
 */

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const wei = (d: Prisma.Decimal) => d.toFixed(0);

/** Average rating with one decimal, or null when there is no visible review. */
export const average = (ratingSum: number, visibleCount: number) =>
  visibleCount > 0 ? Math.round((ratingSum / visibleCount) * 10) / 10 : null;

type ShopRow = Prisma.ShopGetPayload<{ include: { profile: true } }>;

export function shopDto(s: ShopRow) {
  return {
    id: s.id,
    owner: s.owner,
    status: s.status,
    name: s.name,
    category: s.category,
    city: s.city,
    createdAt: iso(s.createdAt),
    reviewCount: s.reviewCount,
    visibleCount: s.visibleCount,
    hiddenCount: s.hiddenCount,
    average: average(s.ratingSum, s.visibleCount),
    description: s.profile?.description ?? "",
    logoUrl: s.profile?.logoKey ? `/api/v1/shops/${s.id}/logo?v=${s.profile.updatedAt.getTime()}` : null,
  };
}

export function productDto(p: { id: number; shopId: number; name: string; priceWei: Prisma.Decimal; active: boolean }) {
  return { id: p.id, shopId: p.shopId, name: p.name, priceWei: wei(p.priceWei), active: p.active };
}

type ReviewRow = Prisma.ReviewGetPayload<{
  include: { purchase: { include: { product: true } }; shop: true };
}>;

export function reviewDto(r: ReviewRow) {
  return {
    id: r.id,
    shopId: r.shopId,
    shopName: r.shop.name,
    shopOwner: r.shop.owner,
    purchaseId: r.purchaseId,
    author: r.author,
    rating: r.hidden ? null : r.rating,
    comment: r.hidden ? null : r.comment,
    version: r.version,
    originalRating: r.hidden ? null : r.originalRating,
    originalComment: r.hidden ? null : r.originalComment,
    createdAt: iso(r.createdAt),
    editedAt: iso(r.editedAt),
    reply: r.replyHidden ? null : r.reply,
    hasReply: r.reply !== null,
    repliedAt: iso(r.repliedAt),
    hidden: r.hidden,
    hideReason: r.hideReason,
    hiddenAt: iso(r.hiddenAt),
    replyHidden: r.replyHidden,
    replyHideReason: r.replyHideReason,
    purchase: {
      amountWei: wei(r.purchase.amountWei),
      productName: r.purchase.product.name,
      paidAt: iso(r.purchase.paidAt),
      refunded: r.purchase.refunded,
    },
    txHash: r.txHash,
  };
}

export const reviewInclude = { purchase: { include: { product: true } }, shop: true } as const;

export { iso, wei };
