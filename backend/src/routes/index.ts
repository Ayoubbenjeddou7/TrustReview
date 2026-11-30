import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { RULES } from "../config/rules";
import { getContract } from "../chain/provider";
import { indexer } from "../chain/indexer/indexer";
import { input, validate } from "../middleware/validation.middleware";
import { currentAddress, optionalAuth, requireAdmin, requireAuth, requireModerator } from "../middleware/auth.middleware";
import { authLimiter, logoUpload, reportLimiter, txLimiter, uploadLimiter } from "../middleware/security.middleware";
import * as auth from "../services/auth.service";
import * as shops from "../services/shop.service";
import * as reviews from "../services/review.service";
import * as me from "../services/me.service";
import * as moderation from "../services/moderation.service";
import * as admin from "../services/admin.service";
import * as tx from "../services/tx.service";

/** Wraps an async handler so that thrown errors reach the error middleware. */
const h =
  (fn: (req: Request, res: Response) => Promise<unknown> | unknown) => (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);

const id = z.object({ id: z.coerce.number().int().positive() });
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "Adresse Ethereum invalide");
const page = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(12) };
const reason = z.enum(["ABUSE", "PERSONAL_DATA", "SPAM", "OFF_TOPIC"]);
const target = z.enum(["REVIEW", "REPLY"]);

export const api = Router();

// ───────── Public ─────────

api.get(
  "/health",
  h(async (_req, res) => res.json({ api: "ok", indexer: await indexer.health() })),
);

/** What the browser needs to talk to the contract directly. */
api.get(
  "/config",
  h(async (_req, res) => {
    const { deployment, contract } = getContract();
    const [owner, moderators] = await Promise.all([contract.owner(), contract.moderators()]);
    res.json({
      contract: deployment.address,
      chainId: deployment.chainId,
      deployBlock: deployment.deployBlock,
      rpcUrl: env.RPC_URL,
      admin: String(owner).toLowerCase(),
      moderators: (moderators as string[]).map((m) => m.toLowerCase()),
      rules: RULES,
    });
  }),
);

api.get(
  "/shops",
  validate({
    query: z.object({
      q: z.string().trim().max(64).optional(),
      category: z.string().trim().max(32).optional(),
      city: z.string().trim().max(32).optional(),
      sort: z.enum(["rating", "reviews", "recent"]).default("rating"),
      ...page,
    }),
  }),
  h(async (_req, res) => res.json(await shops.listShops(input<unknown, shops.ShopQuery>(res).query))),
);

api.get("/shops/filters", h(async (_req, res) => res.json(await shops.shopFilters())));

api.get(
  "/shops/:id",
  optionalAuth,
  validate({ params: id }),
  h(async (req, res) => res.json(await shops.getShop(input<{ id: number }>(res).params.id, req.address))),
);

api.get(
  "/shops/:id/reviews",
  validate({ params: id, query: z.object({ sort: z.enum(["recent", "best", "worst"]).default("recent"), ...page }) }),
  h(async (_req, res) => {
    const { params, query } = input<{ id: number }, { sort: reviews.ReviewSort; page: number; pageSize: number }>(res);
    res.json(await reviews.listShopReviews(params.id, query.sort, query.page, query.pageSize));
  }),
);

api.get(
  "/shops/:id/stats",
  validate({ params: id }),
  h(async (_req, res) => res.json(await shops.shopStats(input<{ id: number }>(res).params.id))),
);

api.get(
  "/shops/:id/logo",
  validate({ params: id }),
  h(async (_req, res) => {
    const logo = await shops.readLogo(input<{ id: number }>(res).params.id);
    res.setHeader("Content-Type", logo.mime);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(logo.data);
  }),
);

api.get(
  "/reviews/:id",
  validate({ params: id }),
  h(async (_req, res) => res.json(await reviews.getReview(input<{ id: number }>(res).params.id))),
);

api.get(
  "/reviews/:id/verify",
  validate({ params: id }),
  h(async (_req, res) => res.json(await reviews.verifyReview(input<{ id: number }>(res).params.id))),
);

api.get("/moderation/history", h(async (_req, res) => res.json(await moderation.history())));

// ───────── Sign-in with the wallet ─────────

api.post(
  "/auth/nonce",
  authLimiter,
  validate({ body: z.object({ address }) }),
  h(async (_req, res) => res.json(await auth.createNonce(input<unknown, unknown, { address: string }>(res).body.address))),
);

api.post(
  "/auth/verify",
  authLimiter,
  validate({ body: z.object({ nonce: z.string().regex(/^[0-9a-f]{32}$/), signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) }) }),
  h(async (_req, res) => {
    const { nonce, signature } = input<unknown, unknown, { nonce: string; signature: string }>(res).body;
    const session = await auth.verifySignIn(nonce, signature);
    res.cookie(auth.SESSION_COOKIE, session.token, auth.sessionCookieOptions());
    res.json(await me.profile(session.address));
  }),
);

api.post(
  "/auth/logout",
  h(async (req, res) => {
    await auth.logout(req.cookies?.[auth.SESSION_COOKIE]);
    res.clearCookie(auth.SESSION_COOKIE, { path: "/" });
    res.status(204).end();
  }),
);

// ───────── Signed-in wallet ─────────

api.get("/me", requireAuth, h(async (req, res) => res.json(await me.profile(currentAddress(req)))));
api.get("/me/balance", requireAuth, h(async (req, res) => res.json(await me.balance(currentAddress(req)))));
api.get("/me/purchases", requireAuth, h(async (req, res) => res.json(await me.myPurchases(currentAddress(req)))));
api.get("/me/merchant", requireAuth, h(async (req, res) => res.json(await me.merchantDashboard(currentAddress(req)))));

api.get("/notifications", requireAuth, h(async (req, res) => res.json(await tx.listNotifications(currentAddress(req)))));
api.post(
  "/notifications/read",
  requireAuth,
  validate({ body: z.object({ id: z.string().max(40).optional() }) }),
  h(async (req, res) => {
    await tx.markRead(currentAddress(req), input<unknown, unknown, { id?: string }>(res).body.id);
    res.status(204).end();
  }),
);

api.post(
  "/transactions",
  requireAuth,
  txLimiter,
  validate({ body: z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }) }),
  h(async (req, res) => res.json(await tx.announce(input<unknown, unknown, { txHash: string }>(res).body.txHash, currentAddress(req)))),
);

api.post(
  "/reviews/:id/reports",
  requireAuth,
  reportLimiter,
  validate({ params: id, body: z.object({ target, reason, note: z.string().trim().max(300).default("") }) }),
  h(async (req, res) => {
    const { params, body } = input<{ id: number }, unknown, { target: "REVIEW" | "REPLY"; reason: z.infer<typeof reason>; note: string }>(res);
    await reviews.reportContent(params.id, currentAddress(req), body);
    res.status(201).json({ ok: true });
  }),
);

// ───────── Merchant (ownership checked against the indexed on-chain owner) ─────────

api.patch(
  "/shops/:id/profile",
  requireAuth,
  validate({ params: id, body: z.object({ description: z.string().trim().max(1000) }) }),
  h(async (req, res) => {
    const { params, body } = input<{ id: number }, unknown, { description: string }>(res);
    await shops.updateProfile(params.id, currentAddress(req), body.description);
    res.status(204).end();
  }),
);

api.post(
  "/shops/:id/logo",
  requireAuth,
  uploadLimiter,
  logoUpload,
  validate({ params: id }),
  h(async (req, res) => {
    await shops.saveLogo(input<{ id: number }>(res).params.id, currentAddress(req), req.file);
    res.status(204).end();
  }),
);

// ───────── Moderators and admin (roles read live from the contract) ─────────

api.get("/moderation/queue", requireAuth, requireModerator, h(async (req, res) => res.json(await moderation.queue(currentAddress(req)))));

api.get(
  "/admin/shops",
  requireAuth,
  requireAdmin,
  validate({ query: z.object({ status: z.enum(["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"]).optional() }) }),
  h(async (_req, res) => res.json(await admin.shopsByStatus(input<unknown, { status?: "PENDING" }>(res).query.status))),
);
api.get("/admin/overview", requireAuth, requireAdmin, h(async (_req, res) => res.json(await admin.overview())));
api.get("/admin/audit", requireAuth, requireAdmin, h(async (_req, res) => res.json(await admin.audit())));
