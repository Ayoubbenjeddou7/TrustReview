import { randomBytes } from "crypto";
import jwt from "jsonwebtoken";
import { getAddress, verifyMessage } from "ethers";
import type { CookieOptions } from "express";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { AppError, badRequest } from "../utils/errors";
import { newId } from "../utils/ids";

/**
 * Sign-in with the wallet only (ARCHITECTURE.md D14), in the spirit of EIP-4361
 * ("Sign-In with Ethereum"):
 *  1. the server builds a one-time message (domain, address, chain, nonce, expiry)
 *     and stores it;
 *  2. the user signs it in MetaMask (personal_sign: no gas, no transaction);
 *  3. the server recovers the signer from the signature and checks it is the
 *     announced address, that the nonce is unused and not expired.
 * No password and no email are ever stored.
 */
export const SESSION_COOKIE = "tr_session";
const NONCE_TTL_MS = 5 * 60 * 1000;

export const sessionCookieOptions = (): CookieOptions => ({
  httpOnly: true, // not readable from JavaScript
  sameSite: "lax", // not sent on cross-site POST requests
  secure: env.NODE_ENV === "production",
  path: "/",
  maxAge: env.SESSION_TTL_HOURS * 3600 * 1000,
});

export function buildSignInMessage(p: { address: string; nonce: string; issuedAt: Date; expiresAt: Date }) {
  const origin = new URL(env.FRONTEND_ORIGIN);
  return [
    `${origin.host} vous demande de vous connecter avec votre compte Ethereum :`,
    p.address,
    "",
    "Connexion à TrustReview. Cette signature est gratuite et n'envoie aucune transaction.",
    "",
    `URI: ${origin.origin}`,
    "Version: 1",
    `Chain ID: ${env.CHAIN_ID}`,
    `Nonce: ${p.nonce}`,
    `Issued At: ${p.issuedAt.toISOString()}`,
    `Expiration Time: ${p.expiresAt.toISOString()}`,
  ].join("\n");
}

/** Step 1: a fresh message to sign, valid 5 minutes, usable once. */
export async function createNonce(rawAddress: string) {
  const address = getAddress(rawAddress); // throws on an invalid address (caught by validation)
  const nonce = randomBytes(16).toString("hex");
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + NONCE_TTL_MS);
  const message = buildSignInMessage({ address, nonce, issuedAt, expiresAt });
  await prisma.authNonce.create({ data: { nonce, address: address.toLowerCase(), message, expiresAt } });
  return { nonce, message };
}

/** Step 2: verify the signature, burn the nonce, open a revocable session. */
export async function verifySignIn(nonce: string, signature: string) {
  const record = await prisma.authNonce.findUnique({ where: { nonce } });
  if (!record) throw badRequest("INVALID_NONCE", "Message de connexion inconnu");
  if (record.usedAt) throw badRequest("NONCE_USED", "Ce message de connexion a déjà été utilisé");
  if (record.expiresAt < new Date()) throw badRequest("NONCE_EXPIRED", "Ce message de connexion a expiré");

  let recovered: string;
  try {
    recovered = verifyMessage(record.message, signature);
  } catch {
    throw badRequest("INVALID_SIGNATURE", "Signature illisible");
  }
  if (recovered.toLowerCase() !== record.address) {
    throw new AppError(401, "INVALID_SIGNATURE", "La signature ne correspond pas à ce wallet");
  }

  // Burn the nonce atomically: a concurrent second use fails here.
  const burned = await prisma.authNonce.updateMany({ where: { nonce, usedAt: null }, data: { usedAt: new Date() } });
  if (burned.count !== 1) throw badRequest("NONCE_USED", "Ce message de connexion a déjà été utilisé");

  const jti = newId();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600 * 1000);
  await prisma.session.create({ data: { id: jti, address: record.address, expiresAt } });
  const token = jwt.sign({ sub: record.address, jti }, env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: `${env.SESSION_TTL_HOURS}h`,
  });
  return { address: record.address, token };
}

export function verifySessionToken(token: string): { sub: string; jti: string } | null {
  try {
    const p = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    if (typeof p.sub !== "string" || typeof p.jti !== "string") return null;
    return { sub: p.sub, jti: p.jti };
  } catch {
    return null;
  }
}

/** Real logout: the session is revoked server-side, the token becomes useless. */
export async function logout(token: string | undefined) {
  if (!token) return;
  const payload = verifySessionToken(token);
  if (!payload) return;
  await prisma.session.updateMany({ where: { id: payload.jti, revokedAt: null }, data: { revokedAt: new Date() } });
}
