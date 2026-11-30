import type { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { env } from "../config/env";
import { AppError } from "../utils/errors";

/**
 * CSRF defence in depth: on top of SameSite=Lax cookies and a strict CORS
 * origin, every state-changing request must carry a custom header. A browser
 * cannot add a custom header to a cross-site form post without a CORS
 * preflight, which our CORS policy refuses for foreign origins.
 */
export function requireCsrfHeader(req: Request, _res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.get("X-Requested-With") !== "TrustReview") {
    return next(new AppError(403, "CSRF_HEADER_MISSING", "En-tête X-Requested-With manquant"));
  }
  next();
}

const limiter = (windowMs: number, limit: number) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: () => env.NODE_ENV === "test",
    handler: (_req, res) =>
      res.status(429).json({ error: { code: "RATE_LIMITED", message: "Trop de requêtes, réessayez dans un instant" } }),
  });

export const authLimiter = limiter(60_000, 20);
export const reportLimiter = limiter(60_000, 10);
export const uploadLimiter = limiter(60_000, 10);
export const txLimiter = limiter(60_000, 60);

/** Logos stay in memory until their real type (magic bytes) is checked. */
export const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_LOGO_MB * 1024 * 1024, files: 1, fields: 2 },
}).single("logo");
