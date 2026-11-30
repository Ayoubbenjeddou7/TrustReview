import { prisma } from "../config/database";
import { readReview } from "../chain/provider";
import { reviewDto, reviewInclude } from "../dto";
import { badRequest, conflict, notFound } from "../utils/errors";
import { newId } from "../utils/ids";

export type ReviewSort = "recent" | "best" | "worst";

export async function listShopReviews(shopId: number, sort: ReviewSort, page: number, pageSize: number) {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop || !["ACTIVE", "SUSPENDED"].includes(shop.status)) throw notFound("Commerce");

  // Hidden reviews are listed (collapsed) so that moderation stays visible, but always after the others.
  const orderBy =
    sort === "best"
      ? [{ hidden: "asc" as const }, { rating: "desc" as const }, { createdAt: "desc" as const }]
      : sort === "worst"
        ? [{ hidden: "asc" as const }, { rating: "asc" as const }, { createdAt: "desc" as const }]
        : [{ createdAt: "desc" as const }];

  const [rows, total] = await Promise.all([
    prisma.review.findMany({ where: { shopId }, include: reviewInclude, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.review.count({ where: { shopId } }),
  ]);
  return { items: rows.map(reviewDto), total, page, pageSize };
}

export async function getReview(id: number) {
  const r = await prisma.review.findUnique({ where: { id }, include: reviewInclude });
  if (!r) throw notFound("Avis");
  return reviewDto(r);
}

/** Reporting is free and off-chain; it only feeds the moderators' queue. */
export async function reportContent(
  reviewId: number,
  reporter: string,
  input: { target: "REVIEW" | "REPLY"; reason: "ABUSE" | "PERSONAL_DATA" | "SPAM" | "OFF_TOPIC"; note: string },
) {
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review) throw notFound("Avis");
  if (input.target === "REPLY" && review.reply === null) throw badRequest("NO_REPLY", "Cet avis n'a pas de réponse");
  const hidden = input.target === "REVIEW" ? review.hidden : review.replyHidden;
  if (hidden) throw conflict("ALREADY_HIDDEN", "Ce contenu est déjà masqué");
  const existing = await prisma.report.findUnique({
    where: { reviewId_target_reporter: { reviewId, target: input.target, reporter } },
  });
  if (existing) throw conflict("ALREADY_REPORTED", "Vous avez déjà signalé ce contenu");
  await prisma.report.create({ data: { id: newId(), reviewId, target: input.target, reason: input.reason, note: input.note, reporter } });
}

/**
 * Server-side comparison between what the site stores and what the contract says.
 * (The public verification page does the same comparison in the browser, reading
 * the contract WITHOUT going through this server.)
 */
export async function verifyReview(id: number) {
  const db = await prisma.review.findUnique({ where: { id } });
  if (!db) throw notFound("Avis");
  const chain = await readReview(id);
  const ts = (d: Date | null) => (d ? Math.floor(d.getTime() / 1000) : 0);

  const fields: { field: string; site: unknown; chain: unknown }[] = [
    { field: "author", site: db.author, chain: chain.author },
    { field: "shopId", site: db.shopId, chain: chain.shopId },
    { field: "purchaseId", site: db.purchaseId, chain: chain.purchaseId },
    { field: "rating", site: db.rating, chain: chain.rating },
    { field: "comment", site: db.comment, chain: chain.comment },
    { field: "version", site: db.version, chain: chain.version },
    { field: "originalComment", site: db.originalComment ?? "", chain: chain.originalComment },
    { field: "createdAt", site: ts(db.createdAt), chain: chain.createdAt },
    { field: "reply", site: db.reply ?? "", chain: chain.reply },
    { field: "hidden", site: db.hidden, chain: chain.hidden },
    { field: "replyHidden", site: db.replyHidden, chain: chain.replyHidden },
  ];
  const checked = fields.map((f) => ({ ...f, ok: f.site === f.chain }));
  return { reviewId: id, match: checked.every((f) => f.ok), fields: checked };
}
