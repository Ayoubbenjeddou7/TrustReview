import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Contract, JsonRpcProvider } from "ethers";
import { prisma } from "../src/config/database";
import { indexer } from "../src/chain/indexer/indexer";
import { ACCOUNT, PRICE, app, as, csrf, rpc, send, signIn, sync } from "./helpers/api";

/**
 * End-to-end scenario against a real Hardhat node: every on-chain action is a
 * real transaction signed by a test account; the database is only ever filled
 * by the indexer.
 */
let shopId = 0;
let productId = 0;

beforeAll(async () => {
  await indexer.init();
  const merchant = await as(ACCOUNT.merchant);
  const admin = await as(ACCOUNT.admin);
  shopId = Number(await merchant.tr.shopCount()) + 1;
  await send(merchant.tr.applyShop("Café Test", "Café", "Tunis"));
  await send(admin.tr.approveShop(shopId));
  productId = Number(await merchant.tr.productCount()) + 1;
  await send(merchant.tr.addProduct(shopId, "Café crème", PRICE));
  await sync();
});

describe("Indexer projection", () => {
  it("indexes shops and products", async () => {
    const res = await request(app).get(`/api/v1/shops/${shopId}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: "Café Test", status: "ACTIVE", average: null });
    expect(res.body.products[0]).toMatchObject({ id: productId, name: "Café crème", priceWei: PRICE.toString(), active: true });
  });

  it("hides pending shops from the public", async () => {
    const m2 = await as(ACCOUNT.merchant2);
    const id = Number(await m2.tr.shopCount()) + 1;
    await send(m2.tr.applyShop("Boutique en attente", "Mode", "Sousse"));
    await sync();
    expect((await request(app).get(`/api/v1/shops/${id}`)).status).toBe(404);
    const owner = await signIn(ACCOUNT.merchant2);
    expect((await owner.agent.get(`/api/v1/shops/${id}`)).body.status).toBe("PENDING");
    const admin = await signIn(ACCOUNT.admin);
    const pending = await admin.agent.get("/api/v1/admin/shops?status=PENDING");
    expect(pending.body.some((s: { id: number }) => s.id === id)).toBe(true);
  });

  it("is idempotent: syncing twice changes nothing", async () => {
    const before = await prisma.chainEvent.count();
    await sync();
    await indexer.syncUpTo();
    expect(await prisma.chainEvent.count()).toBe(before);
  });
});

describe("Purchase → review → reply", () => {
  let purchaseId = 0;
  let reviewId = 0;

  it("indexes a purchase and computes the review rights", async () => {
    const alice = await as(ACCOUNT.alice);
    purchaseId = Number(await alice.tr.purchaseCount()) + 1;
    await send(alice.tr.buy(productId, { value: PRICE }));
    await sync();

    const session = await signIn(ACCOUNT.alice);
    const purchases = (await session.agent.get("/api/v1/me/purchases")).body;
    const p = purchases.find((x: { id: number }) => x.id === purchaseId);
    expect(p).toMatchObject({ canReview: true, refunded: false, review: null, amountWei: PRICE.toString(), feeWei: ((PRICE * 200n) / 10_000n).toString() });

    const merchant = await signIn(ACCOUNT.merchant);
    const dash = (await merchant.agent.get("/api/v1/me/merchant")).body;
    expect(dash.sales.some((s: { id: number }) => s.id === purchaseId)).toBe(true);
    const balance = (await merchant.agent.get("/api/v1/me/balance")).body;
    expect(BigInt(balance.pendingWei)).toBeGreaterThan(0n);
  });

  it("indexes the review, the average and the stats", async () => {
    const alice = await as(ACCOUNT.alice);
    reviewId = Number(await alice.tr.reviewCount()) + 1;
    await send(alice.tr.writeReview(purchaseId, 4, "Très bon café"));
    await sync();

    const shop = (await request(app).get(`/api/v1/shops/${shopId}`)).body;
    expect(shop).toMatchObject({ reviewCount: 1, visibleCount: 1, average: 4 });
    const list = (await request(app).get(`/api/v1/shops/${shopId}/reviews`)).body;
    expect(list.items[0]).toMatchObject({ id: reviewId, rating: 4, comment: "Très bon café", author: alice.address });
    const stats = (await request(app).get(`/api/v1/shops/${shopId}/stats`)).body;
    expect(stats.distribution.find((d: { stars: number }) => d.stars === 4).count).toBe(1);
    expect(stats.reviewRate).toBe(100);

    const session = await signIn(ACCOUNT.alice);
    const p = (await session.agent.get("/api/v1/me/purchases")).body.find((x: { id: number }) => x.id === purchaseId);
    expect(p.canReview).toBe(false);
    expect(p.editableUntil).not.toBeNull();
  });

  it("applies the 30-day cooldown to a second purchase in the same shop", async () => {
    const alice = await as(ACCOUNT.alice);
    const second = Number(await alice.tr.purchaseCount()) + 1;
    await send(alice.tr.buy(productId, { value: PRICE }));
    await sync();
    const session = await signIn(ACCOUNT.alice);
    const p = (await session.agent.get("/api/v1/me/purchases")).body.find((x: { id: number }) => x.id === second);
    expect(p.canReview).toBe(false);
    expect(p.cooldownUntil).not.toBeNull();
  });

  it("indexes an edit (original kept) and a reply, and notifies", async () => {
    const alice = await as(ACCOUNT.alice);
    const merchant = await as(ACCOUNT.merchant);
    await send(alice.tr.editReview(reviewId, 2, "Café froid finalement"));
    await send(merchant.tr.replyToReview(reviewId, "Désolé, nous allons corriger cela."));
    await sync();

    const r = (await request(app).get(`/api/v1/reviews/${reviewId}`)).body;
    expect(r).toMatchObject({ rating: 2, version: 2, originalRating: 4, originalComment: "Très bon café", reply: "Désolé, nous allons corriger cela." });
    expect((await request(app).get(`/api/v1/shops/${shopId}`)).body.average).toBe(2);

    const session = await signIn(ACCOUNT.alice);
    const notes = (await session.agent.get("/api/v1/notifications")).body;
    expect(notes.some((n: { kind: string }) => n.kind === "REPLY")).toBe(true);
  });

  it("indexes a refund without removing the review", async () => {
    const merchant = await as(ACCOUNT.merchant);
    await send(merchant.tr.refund(purchaseId, { value: PRICE }));
    await sync();
    const r = (await request(app).get(`/api/v1/reviews/${reviewId}`)).body;
    expect(r.purchase.refunded).toBe(true);
    expect(r.comment).toBe("Café froid finalement");
  });

  it("verifies a review against the contract and detects a tampered database", async () => {
    const ok = (await request(app).get(`/api/v1/reviews/${reviewId}/verify`)).body;
    expect(ok.match).toBe(true);

    await prisma.review.update({ where: { id: reviewId }, data: { rating: 5, comment: "Le meilleur café de Tunis" } });
    const bad = (await request(app).get(`/api/v1/reviews/${reviewId}/verify`)).body;
    expect(bad.match).toBe(false);
    expect(bad.fields.filter((f: { ok: boolean }) => !f.ok).map((f: { field: string }) => f.field)).toEqual(["rating", "comment"]);

    const admin = await signIn(ACCOUNT.admin);
    const audit = (await admin.agent.get("/api/v1/admin/audit")).body;
    expect(audit.ok).toBe(false);
    expect(audit.issues.some((i: { id: number; field: string }) => i.id === reviewId && i.field === "comment")).toBe(true);

    // The database is only a copy: rebuilding it from the chain repairs everything.
    await indexer.rebuild();
    expect((await request(app).get(`/api/v1/reviews/${reviewId}/verify`)).body.match).toBe(true);
    expect((await admin.agent.get("/api/v1/admin/audit")).body.ok).toBe(true);
  });

  it("the browser can read the contract without the backend", async () => {
    const { contractAbi, loadDeployment } = await import("../src/chain/deployment");
    const directRpc = new JsonRpcProvider(process.env.RPC_URL, 31337, { staticNetwork: true });
    const tr = new Contract(loadDeployment()!.address, contractAbi, directRpc);
    const r = await tr.getReview(reviewId);
    expect(r.comment).toBe("Café froid finalement");
    directRpc.destroy();
  });
});

describe("Reports and moderation", () => {
  let reviewId = 0;

  beforeAll(async () => {
    const bob = await as(ACCOUNT.bob);
    const purchaseId = Number(await bob.tr.purchaseCount()) + 1;
    await send(bob.tr.buy(productId, { value: PRICE }));
    reviewId = Number(await bob.tr.reviewCount()) + 1;
    await send(bob.tr.writeReview(purchaseId, 1, "Appelez le gérant au 22 123 456"));
    await sync();
  });

  it("lets a user report once, and shows it to moderators", async () => {
    const alice = await signIn(ACCOUNT.alice);
    const body = { target: "REVIEW", reason: "PERSONAL_DATA", note: "Numéro de téléphone" };
    expect((await alice.agent.post(`/api/v1/reviews/${reviewId}/reports`).set(csrf).send(body)).status).toBe(201);
    const again = await alice.agent.post(`/api/v1/reviews/${reviewId}/reports`).set(csrf).send(body);
    expect(again.body.error.code).toBe("ALREADY_REPORTED");
    expect((await alice.agent.post(`/api/v1/reviews/${reviewId}/reports`).set(csrf).send({ ...body, target: "REPLY" })).body.error.code).toBe("NO_REPLY");

    const mod = await signIn(ACCOUNT.mod1);
    const q = (await mod.agent.get("/api/v1/moderation/queue")).body;
    const item = q.find((i: { reviewId: number }) => i.reviewId === reviewId);
    expect(item).toMatchObject({ target: "REVIEW", hidden: false, votesInRound: 0, iVoted: false, proposal: "HIDE" });
    expect(item.reasons.PERSONAL_DATA).toBe(1);
  });

  it("shows live votes, hides at quorum, and stops returning the text", async () => {
    const m1 = await as(ACCOUNT.mod1);
    const m2 = await as(ACCOUNT.mod2);
    await send(m1.tr.voteHide(reviewId, 0, 2));
    await sync();
    const mod = await signIn(ACCOUNT.mod1);
    const item = (await mod.agent.get("/api/v1/moderation/queue")).body.find((i: { reviewId: number }) => i.reviewId === reviewId);
    expect(item).toMatchObject({ votesInRound: 1, iVoted: true });

    await send(m2.tr.voteHide(reviewId, 0, 2));
    await sync();
    const r = (await request(app).get(`/api/v1/reviews/${reviewId}`)).body;
    expect(r).toMatchObject({ hidden: true, hideReason: "PERSONAL_DATA", comment: null, rating: null });
    // Hidden content stays reachable so that a "restore" vote is possible.
    const done = (await mod.agent.get("/api/v1/moderation/queue")).body.find((i: { reviewId: number }) => i.reviewId === reviewId);
    expect(done).toMatchObject({ hidden: true, votesInRound: 0, proposal: "RESTORE", iVoted: false });

    const history = (await request(app).get("/api/v1/moderation/history")).body;
    expect(history[0]).toMatchObject({ reviewId, decision: "HIDDEN", reason: "PERSONAL_DATA" });

    // Reporting hidden content is pointless.
    const bob = await signIn(ACCOUNT.bob);
    const rep = await bob.agent.post(`/api/v1/reviews/${reviewId}/reports`).set(csrf).send({ target: "REVIEW", reason: "SPAM" });
    expect(rep.body.error.code).toBe("ALREADY_HIDDEN");
  });

  it("keeps reports and shop profiles through a rebuild", async () => {
    const merchant = await signIn(ACCOUNT.merchant);
    expect((await merchant.agent.patch(`/api/v1/shops/${shopId}/profile`).set(csrf).send({ description: "Torréfaction maison" })).status).toBe(204);
    const reportsBefore = await prisma.report.count();
    await indexer.rebuild();
    expect((await request(app).get(`/api/v1/shops/${shopId}`)).body.description).toBe("Torréfaction maison");
    expect(await prisma.report.count()).toBe(reportsBefore);
  });
});

describe("Merchant profile and logo", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

  it("only the on-chain owner edits the shop profile", async () => {
    const other = await signIn(ACCOUNT.merchant2);
    const res = await other.agent.patch(`/api/v1/shops/${shopId}/profile`).set(csrf).send({ description: "Pirate" });
    expect(res.status).toBe(403);
  });

  it("accepts a real PNG and rejects a disguised file", async () => {
    const merchant = await signIn(ACCOUNT.merchant);
    const ok = await merchant.agent.post(`/api/v1/shops/${shopId}/logo`).set(csrf).attach("logo", png, { filename: "logo.png", contentType: "image/png" });
    expect(ok.status).toBe(204);
    const fake = await merchant.agent
      .post(`/api/v1/shops/${shopId}/logo`)
      .set(csrf)
      .attach("logo", Buffer.from("<script>alert(1)</script>"), { filename: "logo.png", contentType: "image/png" });
    expect(fake.body.error.code).toBe("UNSUPPORTED_TYPE");

    const shop = (await request(app).get(`/api/v1/shops/${shopId}`)).body;
    const logo = await request(app).get(shop.logoUrl);
    expect(logo.status).toBe(200);
    expect(logo.headers["content-type"]).toBe("image/png");
    expect(logo.headers["x-content-type-options"]).toBe("nosniff");
  });
});

describe("POST /transactions", () => {
  it("syncs immediately after the user's own transaction", async () => {
    const bob = await as(ACCOUNT.bob);
    const purchaseId = Number(await bob.tr.purchaseCount()) + 1;
    const receipt = await send(bob.tr.buy(productId, { value: PRICE }));
    const session = await signIn(ACCOUNT.bob);
    const res = await session.agent.post("/api/v1/transactions").set(csrf).send({ txHash: receipt.hash });
    expect(res.body.status).toBe("SUCCESS");
    expect(await prisma.purchase.findUnique({ where: { id: purchaseId } })).not.toBeNull();
  });

  it("refuses someone else's transaction and a transaction to another address", async () => {
    const bob = await as(ACCOUNT.bob);
    const receipt = await send(bob.tr.buy(productId, { value: PRICE }));
    const alice = await signIn(ACCOUNT.alice);
    expect((await alice.agent.post("/api/v1/transactions").set(csrf).send({ txHash: receipt.hash })).status).toBe(403);

    const plain = await send((await rpc.getSigner(ACCOUNT.alice)).sendTransaction({ to: bob.address, value: 1n }));
    const res = await alice.agent.post("/api/v1/transactions").set(csrf).send({ txHash: plain.hash });
    expect(res.body.error.code).toBe("WRONG_CONTRACT");
  });
});
