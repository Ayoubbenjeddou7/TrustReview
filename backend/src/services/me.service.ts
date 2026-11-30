import { prisma } from "../config/database";
import { RULES } from "../config/rules";
import { getContract, readRoles } from "../chain/provider";
import { iso, productDto, reviewDto, reviewInclude, shopDto, wei } from "../dto";

/** Everything the interface needs about the signed-in wallet. Roles come from the chain. */
export async function profile(address: string) {
  const [roles, shops, unread] = await Promise.all([
    readRoles(address),
    prisma.shop.findMany({ where: { owner: address }, select: { id: true, status: true } }),
    prisma.notification.count({ where: { address, readAt: null } }),
  ]);
  return {
    address,
    isAdmin: roles.isAdmin,
    isModerator: roles.isModerator,
    isMerchant: shops.length > 0,
    shops,
    unreadNotifications: unread,
  };
}

/** ETH the wallet can withdraw (earnings or refunds), read from the contract. */
export async function balance(address: string) {
  const { contract } = getContract();
  const pending: bigint = await contract.pendingWithdrawals(address);
  return { pendingWei: pending.toString() };
}

/**
 * Purchases with the review rights computed exactly like the contract:
 * 90-day window, one review per purchase, 30-day cooldown per shop.
 */
export async function myPurchases(address: string) {
  const purchases = await prisma.purchase.findMany({
    where: { buyer: address },
    include: { shop: true, product: true, review: true },
    orderBy: { paidAt: "desc" },
  });
  const myReviews = await prisma.review.findMany({ where: { author: address }, select: { shopId: true, createdAt: true } });
  const lastByShop = new Map<number, number>();
  for (const r of myReviews) lastByShop.set(r.shopId, Math.max(lastByShop.get(r.shopId) ?? 0, r.createdAt.getTime()));

  const now = Date.now();
  return purchases.map((p) => {
    const reviewDeadline = p.paidAt.getTime() + RULES.reviewWindowMs;
    const last = lastByShop.get(p.shopId);
    const cooldownUntil = last !== undefined && last + RULES.reviewCooldownMs > now ? last + RULES.reviewCooldownMs : null;
    const canReview = !p.review && now <= reviewDeadline && cooldownUntil === null;
    const editableUntil = p.review && p.review.version === 1 && !p.review.hidden ? p.review.createdAt.getTime() + RULES.editWindowMs : null;
    return {
      id: p.id,
      shop: { id: p.shop.id, name: p.shop.name, status: p.shop.status },
      product: { id: p.product.id, name: p.product.name },
      amountWei: wei(p.amountWei),
      feeWei: wei(p.feeWei),
      paidAt: iso(p.paidAt),
      refunded: p.refunded,
      refundedAt: iso(p.refundedAt),
      txHash: p.txHash,
      review: p.review
        ? { id: p.review.id, rating: p.review.rating, comment: p.review.comment, version: p.review.version, hidden: p.review.hidden, createdAt: iso(p.review.createdAt) }
        : null,
      canReview,
      reviewDeadline: new Date(reviewDeadline).toISOString(),
      cooldownUntil: cooldownUntil ? new Date(cooldownUntil).toISOString() : null,
      editableUntil: editableUntil && editableUntil > now ? new Date(editableUntil).toISOString() : null,
    };
  });
}

/** Merchant space: own shops (any status), products, sales, reviews to answer. */
export async function merchantDashboard(address: string) {
  const shops = await prisma.shop.findMany({
    where: { owner: address },
    include: { profile: true, products: { orderBy: { id: "asc" } } },
    orderBy: { id: "asc" },
  });
  const shopIds = shops.map((s) => s.id);
  const now = Date.now();
  const [sales, toAnswer] = await Promise.all([
    prisma.purchase.findMany({
      where: { shopId: { in: shopIds } },
      include: { product: true, review: { select: { id: true, rating: true, hidden: true } } },
      orderBy: { paidAt: "desc" },
      take: 100,
    }),
    prisma.review.findMany({
      where: { shopId: { in: shopIds }, reply: null },
      include: reviewInclude,
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return {
    shops: shops.map((s) => ({ ...shopDto(s), products: s.products.map(productDto) })),
    sales: sales.map((p) => ({
      id: p.id,
      shopId: p.shopId,
      buyer: p.buyer,
      product: p.product.name,
      amountWei: wei(p.amountWei),
      feeWei: wei(p.feeWei),
      paidAt: iso(p.paidAt),
      refunded: p.refunded,
      refundableUntil: !p.refunded && p.paidAt.getTime() + RULES.refundWindowMs > now ? new Date(p.paidAt.getTime() + RULES.refundWindowMs).toISOString() : null,
      review: p.review,
    })),
    toAnswer: toAnswer.map(reviewDto),
  };
}
