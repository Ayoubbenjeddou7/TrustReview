import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/database";
import { SESSION_COOKIE, verifySessionToken } from "../services/auth.service";
import { readRoles } from "../chain/provider";
import { forbidden, unauthorized } from "../utils/errors";

declare module "express-serve-static-core" {
  interface Request {
    /** Lowercase wallet address of the signed-in user. */
    address?: string;
  }
}

/** Resolves the user from the session cookie ONLY (never from a header or body field). */
async function resolveAddress(req: Request): Promise<string | undefined> {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return undefined;
  const payload = verifySessionToken(token);
  if (!payload) return undefined;
  const session = await prisma.session.findUnique({ where: { id: payload.jti } });
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.address !== payload.sub) return undefined;
  return session.address;
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  req.address = await resolveAddress(req);
  next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  req.address = await resolveAddress(req);
  if (!req.address) return next(unauthorized("Connectez-vous avec votre wallet"));
  next();
}

/** Admin = owner() of the contract, read live from the chain. */
export async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  try {
    const roles = await readRoles(currentAddress(req));
    if (!roles.isAdmin) return next(forbidden("Réservé à l'administrateur"));
    next();
  } catch (err) {
    next(err);
  }
}

/** Moderator = one of the 3 addresses fixed in the contract, read live from the chain. */
export async function requireModerator(req: Request, _res: Response, next: NextFunction) {
  try {
    const roles = await readRoles(currentAddress(req));
    if (!roles.isModerator) return next(forbidden("Réservé aux modérateurs"));
    next();
  } catch (err) {
    next(err);
  }
}

export function currentAddress(req: Request): string {
  if (!req.address) throw unauthorized("Connectez-vous avec votre wallet");
  return req.address;
}
