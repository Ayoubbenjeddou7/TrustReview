import { prisma } from "../config/database";
import { getContract, HIDE_REASON } from "../chain/provider";
import { iso, reviewInclude } from "../dto";

const TARGET_INDEX = { REVIEW: 0, REPLY: 1 } as const;

/**
 * Moderation queue: every reported content, every content with a vote in
 * progress, and every hidden content (so that a moderation mistake can be
 * corrected by a "restore" vote). The vote state is read LIVE from the
 * contract (votes in the current round, did I already vote), so it is always
 * exact. Moderators see the full text here, since they must judge it.
 */
export async function queue(moderator: string) {
  const [reports, recentVotes, hidden] = await Promise.all([
    prisma.report.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.moderationVote.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    prisma.review.findMany({ where: { OR: [{ hidden: true }, { replyHidden: true }] }, select: { id: true, hidden: true, replyHidden: true } }),
  ]);

  const keys = new Map<string, { reviewId: number; target: "REVIEW" | "REPLY" }>();
  for (const r of reports) keys.set(`${r.reviewId}:${r.target}`, { reviewId: r.reviewId, target: r.target });
  for (const v of recentVotes) keys.set(`${v.reviewId}:${v.target}`, { reviewId: v.reviewId, target: v.target });
  for (const h of hidden) {
    if (h.hidden) keys.set(`${h.id}:REVIEW`, { reviewId: h.id, target: "REVIEW" });
    if (h.replyHidden) keys.set(`${h.id}:REPLY`, { reviewId: h.id, target: "REPLY" });
  }

  const { contract } = getContract();
  const items = [];
  for (const { reviewId, target } of keys.values()) {
    const review = await prisma.review.findUnique({ where: { id: reviewId }, include: reviewInclude });
    if (!review) continue;
    const [m, voted] = await Promise.all([
      contract.getModeration(reviewId, TARGET_INDEX[target]),
      contract.hasVoted(reviewId, TARGET_INDEX[target], moderator),
    ]);
    const hidden: boolean = m.hidden;
    const votes = Number(m.votes);
    const related = reports.filter((r) => r.reviewId === reviewId && r.target === target && r.createdAt > (review.hiddenAt ?? new Date(0)));
    // Visible content without reports nor vote in progress is not in the queue.
    if (!hidden && votes === 0 && related.length === 0) continue;

    const reasons: Record<string, number> = {};
    for (const r of related) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;

    items.push({
      reviewId,
      target,
      shopId: review.shopId,
      shopName: review.shop.name,
      shopOwner: review.shop.owner,
      author: review.author,
      rating: review.rating,
      text: target === "REVIEW" ? review.comment : (review.reply ?? ""),
      createdAt: iso(target === "REVIEW" ? review.createdAt : review.repliedAt),
      hidden,
      hideReason: hidden ? HIDE_REASON[Number(m.reason)] : null,
      votesInRound: votes,
      iVoted: Boolean(voted),
      /** what a vote now would do */
      proposal: hidden ? "RESTORE" : "HIDE",
      conflict: moderator === review.author || moderator === review.shop.owner,
      reports: related.map((r) => ({ reason: r.reason, note: r.note, createdAt: iso(r.createdAt) })),
      reasons,
    });
  }
  // Pending decisions first; settled hidden content (restore possible) last.
  const settled = (i: { hidden: boolean; votesInRound: number }) => (i.hidden && i.votesInRound === 0 ? 1 : 0);
  items.sort((a, b) => settled(a) - settled(b) || b.votesInRound - a.votesInRound || b.reports.length - a.reports.length);
  return items;
}

/** Public history of every moderation decision (transparency). */
export async function history() {
  const events = await prisma.chainEvent.findMany({
    where: { eventName: { in: ["ContentHidden", "ContentRestored"] } },
    orderBy: [{ blockNumber: "desc" }, { logIndex: "desc" }],
    take: 100,
  });
  const votes = await prisma.moderationVote.findMany({ orderBy: { createdAt: "desc" }, take: 300 });
  return events.map((e) => {
    const args = e.args as Record<string, string>;
    const reviewId = Number(args.reviewId);
    const target = Number(args.target) === 0 ? "REVIEW" : "REPLY";
    const hide = e.eventName === "ContentHidden";
    return {
      reviewId,
      target,
      decision: hide ? "HIDDEN" : "RESTORED",
      reason: hide ? HIDE_REASON[Number(args.reason)] : null,
      at: iso(e.blockTimestamp),
      txHash: e.txHash,
      voters: votes
        .filter((v) => v.reviewId === reviewId && v.target === target && v.hide === hide && v.createdAt <= e.blockTimestamp)
        .slice(0, 3)
        .map((v) => v.moderator),
    };
  });
}
