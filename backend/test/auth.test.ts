import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { Wallet } from "ethers";
import { prisma } from "../src/config/database";
import { RULES } from "../src/config/rules";
import { buildSignInMessage } from "../src/services/auth.service";
import { getContract } from "../src/chain/provider";
import { indexer } from "../src/chain/indexer/indexer";
import { ACCOUNT, app, as, csrf, signIn } from "./helpers/api";

beforeAll(async () => {
  await indexer.init();
});

describe("Business constants", () => {
  it("mirror the contract exactly", async () => {
    const { contract } = getContract();
    const DAY = 86_400_000;
    expect(Number(await contract.FEE_BPS())).toBe(RULES.feeBps);
    expect(Number(await contract.REVIEW_WINDOW()) * 1000).toBe(RULES.reviewWindowMs);
    expect(Number(await contract.EDIT_WINDOW()) * 1000).toBe(RULES.editWindowMs);
    expect(Number(await contract.REVIEW_COOLDOWN()) * 1000).toBe(RULES.reviewCooldownMs);
    expect(Number(await contract.REFUND_WINDOW()) * 1000).toBe(RULES.refundWindowMs);
    expect(Number(await contract.MAX_COMMENT_BYTES())).toBe(RULES.maxCommentBytes);
    expect(Number(await contract.MODERATION_QUORUM())).toBe(RULES.moderationQuorum);
    expect(RULES.reviewWindowMs).toBe(90 * DAY);
  });
});

describe("Sign-in with the wallet", () => {
  it("builds an EIP-4361-style message bound to the domain, chain and nonce", () => {
    const msg = buildSignInMessage({ address: "0xabc", nonce: "n0nce", issuedAt: new Date(0), expiresAt: new Date(1000) });
    expect(msg).toContain("localhost:5174");
    expect(msg).toContain("Chain ID: 31337");
    expect(msg).toContain("Nonce: n0nce");
    expect(msg).toContain("aucune transaction");
  });

  it("signs in with a valid signature and reads roles from the chain", async () => {
    const admin = await signIn(ACCOUNT.admin);
    const me = await admin.agent.get("/api/v1/me");
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ address: admin.address, isAdmin: true, isModerator: false });

    const mod = await signIn(ACCOUNT.mod1);
    expect((await mod.agent.get("/api/v1/me")).body).toMatchObject({ isAdmin: false, isModerator: true });
  });

  it("sets an httpOnly session cookie", async () => {
    const { signer, address } = await as(ACCOUNT.alice);
    const n = await request(app).post("/api/v1/auth/nonce").set(csrf).send({ address });
    const res = await request(app)
      .post("/api/v1/auth/verify")
      .set(csrf)
      .send({ nonce: n.body.nonce, signature: await signer.signMessage(n.body.message) });
    const cookie = String(res.headers["set-cookie"]);
    expect(cookie).toContain("tr_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
  });

  it("refuses a replayed nonce", async () => {
    const { signer, address } = await as(ACCOUNT.alice);
    const n = await request(app).post("/api/v1/auth/nonce").set(csrf).send({ address });
    const body = { nonce: n.body.nonce, signature: await signer.signMessage(n.body.message) };
    expect((await request(app).post("/api/v1/auth/verify").set(csrf).send(body)).status).toBe(200);
    const again = await request(app).post("/api/v1/auth/verify").set(csrf).send(body);
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe("NONCE_USED");
  });

  it("refuses a signature from another wallet", async () => {
    const { address } = await as(ACCOUNT.alice);
    const n = await request(app).post("/api/v1/auth/nonce").set(csrf).send({ address });
    const intruder = Wallet.createRandom();
    const res = await request(app)
      .post("/api/v1/auth/verify")
      .set(csrf)
      .send({ nonce: n.body.nonce, signature: await intruder.signMessage(n.body.message) });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_SIGNATURE");
  });

  it("refuses an expired message", async () => {
    const { signer, address } = await as(ACCOUNT.alice);
    const n = await request(app).post("/api/v1/auth/nonce").set(csrf).send({ address });
    await prisma.authNonce.update({ where: { nonce: n.body.nonce }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await request(app)
      .post("/api/v1/auth/verify")
      .set(csrf)
      .send({ nonce: n.body.nonce, signature: await signer.signMessage(n.body.message) });
    expect(res.body.error.code).toBe("NONCE_EXPIRED");
  });

  it("refuses an invalid address", async () => {
    const res = await request(app).post("/api/v1/auth/nonce").set(csrf).send({ address: "0x123" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("revokes the session on logout", async () => {
    const { agent } = await signIn(ACCOUNT.bob);
    expect((await agent.get("/api/v1/me")).status).toBe(200);
    expect((await agent.post("/api/v1/auth/logout").set(csrf)).status).toBe(204);
    expect((await agent.get("/api/v1/me")).status).toBe(401);
  });
});

describe("API security", () => {
  it("requires the CSRF header on state-changing requests", async () => {
    const res = await request(app).post("/api/v1/auth/nonce").send({ address: "0x" + "1".repeat(40) });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CSRF_HEADER_MISSING");
  });

  it("requires a session for private routes", async () => {
    expect((await request(app).get("/api/v1/me/purchases")).status).toBe(401);
    expect((await request(app).get("/api/v1/moderation/queue")).status).toBe(401);
  });

  it("reads admin and moderator roles from the contract", async () => {
    const outsider = await signIn(ACCOUNT.outsider);
    expect((await outsider.agent.get("/api/v1/admin/overview")).status).toBe(403);
    expect((await outsider.agent.get("/api/v1/moderation/queue")).status).toBe(403);
    const admin = await signIn(ACCOUNT.admin);
    expect((await admin.agent.get("/api/v1/admin/overview")).status).toBe(200);
    expect((await admin.agent.get("/api/v1/moderation/queue")).status).toBe(403); // admin is not a moderator
    const mod = await signIn(ACCOUNT.mod2);
    expect((await mod.agent.get("/api/v1/moderation/queue")).status).toBe(200);
    expect((await mod.agent.get("/api/v1/admin/overview")).status).toBe(403);
  });

  it("validates route parameters", async () => {
    expect((await request(app).get("/api/v1/shops/abc")).status).toBe(400);
    expect((await request(app).get("/api/v1/shops/999")).status).toBe(404);
  });
});
