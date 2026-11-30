import type { LogDescription } from "ethers";
import type { Tx } from "../../config/database";
import { HIDE_REASON, SHOP_STATUS, TARGET } from "../provider";
import type { Deployment } from "../deployment";
import { newId } from "../../utils/ids";

export interface EventContext {
  tx: Tx;
  deployment: Deployment;
  txHash: string;
  blockTimestamp: Date;
  /** true during a rebuild: no notifications are re-sent. */
  replaying: boolean;
}

const n = (v: unknown) => Number(v as bigint);
const a = (v: unknown) => String(v).toLowerCase();

/** JSON-safe copy of the event arguments (bigint -> string). */
export function argsToJson(parsed: LogDescription): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  parsed.fragment.inputs.forEach((input, i) => {
    const v = parsed.args[i];
    out[input.name] = typeof v === "bigint" ? v.toString() : v;
  });
  return out;
}

async function notify(ctx: EventContext, address: string, kind: string, message: string, link: string) {
  if (ctx.replaying) return;
  await ctx.tx.notification.create({ data: { id: newId(), address: address.toLowerCase(), kind, message, link } });
}

/**
 * Applies ONE contract event to the database projection. The rules mirror the
 * contract exactly (same counters, same states), so a full replay from the
 * deployment block always rebuilds the same state.
 */
export async function applyEvent(ctx: EventContext, ev: LogDescription): Promise<void> {
  const { tx, blockTimestamp: at } = ctx;
  const x = ev.args;

  switch (ev.name) {
    case "ShopApplied": {
      const shopId = n(x.shopId);
      await tx.shop.create({
        data: { id: shopId, owner: a(x.owner), status: "PENDING", name: x.name, category: x.category, city: x.city, createdAt: at },
      });
      await notify(ctx, ctx.deployment.admin, "SHOP_APPLIED", `Nouvelle demande de commerce : ${x.name}`, "/admin");
      return;
    }

    case "ShopStatusChanged": {
      const status = SHOP_STATUS[n(x.status)]!;
      const shop = await tx.shop.update({ where: { id: n(x.shopId) }, data: { status } });
      const label = { PENDING: "en attente", ACTIVE: "actif", SUSPENDED: "suspendu", REJECTED: "refusé" }[status];
      await notify(ctx, shop.owner, "SHOP_STATUS", `Votre commerce « ${shop.name} » est maintenant ${label}.`, "/commercant");
      return;
    }

    case "ProductAdded":
      await tx.product.create({
        data: { id: n(x.productId), shopId: n(x.shopId), name: x.name, priceWei: x.price.toString(), active: true },
      });
      return;

    case "ProductUpdated":
      await tx.product.update({ where: { id: n(x.productId) }, data: { priceWei: x.price.toString(), active: x.active } });
      return;

    case "Purchased": {
      const purchase = await tx.purchase.create({
        data: {
          id: n(x.purchaseId),
          buyer: a(x.buyer),
          shopId: n(x.shopId),
          productId: n(x.productId),
          amountWei: x.amount.toString(),
          feeWei: x.fee.toString(),
          paidAt: at,
          txHash: ctx.txHash,
        },
        include: { shop: true, product: true },
      });
      await notify(ctx, purchase.shop.owner, "PURCHASE", `Nouvel achat : ${purchase.product.name}`, "/commercant");
      return;
    }

    case "Refunded": {
      const purchase = await tx.purchase.update({
        where: { id: n(x.purchaseId) },
        data: { refunded: true, refundedAt: at },
        include: { shop: true },
      });
      await notify(
        ctx,
        purchase.buyer,
        "REFUND",
        `${purchase.shop.name} vous a remboursé. Le montant est disponible au retrait, et vous gardez le droit de laisser un avis.`,
        "/mes-achats",
      );
      return;
    }

    case "ReviewPosted": {
      const reviewId = n(x.reviewId);
      const shopId = n(x.shopId);
      const rating = n(x.rating);
      await tx.review.create({
        data: {
          id: reviewId,
          purchaseId: n(x.purchaseId),
          shopId,
          author: a(x.author),
          rating,
          comment: x.comment,
          createdAt: at,
          txHash: ctx.txHash,
        },
      });
      const shop = await tx.shop.update({
        where: { id: shopId },
        data: { reviewCount: { increment: 1 }, visibleCount: { increment: 1 }, ratingSum: { increment: rating } },
      });
      await notify(ctx, shop.owner, "REVIEW", `Nouvel avis ${rating}★ sur ${shop.name}`, `/commerces/${shopId}#avis-${reviewId}`);
      return;
    }

    case "ReviewEdited": {
      const reviewId = n(x.reviewId);
      const before = await tx.review.findUniqueOrThrow({ where: { id: reviewId } });
      const rating = n(x.rating);
      await tx.review.update({
        where: { id: reviewId },
        data: {
          originalRating: before.rating,
          originalComment: before.comment,
          rating,
          comment: x.comment,
          version: 2,
          editedAt: at,
        },
      });
      // An edit is only possible while the review is visible: it always counts in the average.
      await tx.shop.update({ where: { id: before.shopId }, data: { ratingSum: { increment: rating - before.rating } } });
      return;
    }

    case "ReplyPosted": {
      const review = await tx.review.update({
        where: { id: n(x.reviewId) },
        data: { reply: x.reply, repliedAt: at },
        include: { shop: true },
      });
      await notify(ctx, review.author, "REPLY", `${review.shop.name} a répondu à votre avis.`, `/commerces/${review.shopId}#avis-${review.id}`);
      return;
    }

    case "ModerationVote":
      await tx.moderationVote.create({
        data: {
          reviewId: n(x.reviewId),
          target: TARGET[n(x.target)],
          moderator: a(x.moderator),
          hide: x.hide,
          reason: x.hide ? HIDE_REASON[n(x.reason)] : null,
          votes: n(x.votes),
          createdAt: at,
          txHash: ctx.txHash,
        },
      });
      return;

    case "ContentHidden":
    case "ContentRestored": {
      const hide = ev.name === "ContentHidden";
      const reviewId = n(x.reviewId);
      const target = TARGET[n(x.target)];
      const reason = hide ? HIDE_REASON[n(x.reason)] : null;
      const review = await tx.review.findUniqueOrThrow({ where: { id: reviewId }, include: { shop: true } });

      if (target === "REVIEW") {
        await tx.review.update({ where: { id: reviewId }, data: { hidden: hide, hideReason: reason, hiddenAt: hide ? at : null } });
        await tx.shop.update({
          where: { id: review.shopId },
          data: hide
            ? { visibleCount: { decrement: 1 }, hiddenCount: { increment: 1 }, ratingSum: { decrement: review.rating } }
            : { visibleCount: { increment: 1 }, hiddenCount: { decrement: 1 }, ratingSum: { increment: review.rating } },
        });
        await notify(
          ctx,
          review.author,
          "MODERATION",
          hide ? "Votre avis a été masqué par les modérateurs (il n'est pas supprimé)." : "Votre avis est de nouveau visible.",
          `/commerces/${review.shopId}#avis-${reviewId}`,
        );
      } else {
        await tx.review.update({ where: { id: reviewId }, data: { replyHidden: hide, replyHideReason: reason } });
        await notify(
          ctx,
          review.shop.owner,
          "MODERATION",
          hide ? "Votre réponse à un avis a été masquée par les modérateurs." : "Votre réponse est de nouveau visible.",
          `/commerces/${review.shopId}#avis-${reviewId}`,
        );
      }
      return;
    }

    // Money movements only need the raw journal (ChainEvent).
    case "Withdrawn":
    case "FeesWithdrawn":
    case "OwnershipTransferStarted":
    case "OwnershipTransferred":
      return;
  }
}
