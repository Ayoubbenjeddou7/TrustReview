import { prisma } from "../config/database";
import { getContract, provider, readReview, SHOP_STATUS } from "../chain/provider";
import { shopDto } from "../dto";

export async function shopsByStatus(status?: "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED") {
  const shops = await prisma.shop.findMany({
    where: status ? { status } : {},
    include: { profile: true },
    orderBy: { createdAt: "desc" },
  });
  return shops.map(shopDto);
}

export async function overview() {
  const { contract, deployment } = getContract();
  const [fees, balance, owner, moderators, shops, purchases, reviews, hidden, openReports] = await Promise.all([
    contract.accruedFees() as Promise<bigint>,
    provider.getBalance(deployment.address),
    contract.owner() as Promise<string>,
    contract.moderators() as Promise<string[]>,
    prisma.shop.groupBy({ by: ["status"], _count: true }),
    prisma.purchase.count(),
    prisma.review.count(),
    prisma.review.count({ where: { hidden: true } }),
    prisma.report.count({ where: { review: { hidden: false } } }),
  ]);
  return {
    contract: deployment.address,
    admin: owner.toLowerCase(),
    moderators: moderators.map((m) => m.toLowerCase()),
    accruedFeesWei: fees.toString(),
    contractBalanceWei: balance.toString(),
    shops: Object.fromEntries(shops.map((s) => [s.status, s._count])),
    purchases,
    reviews,
    hiddenReviews: hidden,
    openReports,
  };
}

/**
 * Global audit: every shop and every review in the database is compared with
 * the contract. Any manual change in the database shows up here.
 */
export async function audit() {
  const { contract } = getContract();
  const issues: { kind: "SHOP" | "REVIEW"; id: number; field: string; site: unknown; chain: unknown }[] = [];

  const shops = await prisma.shop.findMany({ orderBy: { id: "asc" } });
  const chainShopCount = Number(await contract.shopCount());
  if (chainShopCount !== shops.length) issues.push({ kind: "SHOP", id: 0, field: "count", site: shops.length, chain: chainShopCount });
  for (const s of shops) {
    const c = await contract.getShop(s.id);
    const pairs: [string, unknown, unknown][] = [
      ["owner", s.owner, c.owner.toLowerCase()],
      ["status", s.status, SHOP_STATUS[Number(c.status)]],
      ["name", s.name, c.name],
      ["reviewCount", s.reviewCount, Number(c.reviewCount)],
      ["visibleCount", s.visibleCount, Number(c.visibleCount)],
      ["ratingSum", s.ratingSum, Number(c.ratingSum)],
    ];
    for (const [field, site, chain] of pairs) if (site !== chain) issues.push({ kind: "SHOP", id: s.id, field, site, chain });
  }

  const reviews = await prisma.review.findMany({ orderBy: { id: "asc" } });
  const chainReviewCount = Number(await contract.reviewCount());
  if (chainReviewCount !== reviews.length) issues.push({ kind: "REVIEW", id: 0, field: "count", site: reviews.length, chain: chainReviewCount });
  for (const r of reviews) {
    const c = await readReview(r.id);
    const pairs: [string, unknown, unknown][] = [
      ["author", r.author, c.author],
      ["rating", r.rating, c.rating],
      ["comment", r.comment, c.comment],
      ["reply", r.reply ?? "", c.reply],
      ["hidden", r.hidden, c.hidden],
      ["replyHidden", r.replyHidden, c.replyHidden],
    ];
    for (const [field, site, chain] of pairs) if (site !== chain) issues.push({ kind: "REVIEW", id: r.id, field, site, chain });
  }

  return { checkedShops: shops.length, checkedReviews: reviews.length, ok: issues.length === 0, issues };
}
