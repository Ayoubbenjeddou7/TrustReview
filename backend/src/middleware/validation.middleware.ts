import type { NextFunction, Request, Response } from "express";
import { z, type ZodTypeAny } from "zod";

/**
 * Validates params, query and body with Zod before the controller runs.
 * The parsed (typed, coerced) values are stored in res.locals.input.
 */
export const validate =
  (schemas: { params?: ZodTypeAny; query?: ZodTypeAny; body?: ZodTypeAny }) =>
  (req: Request, res: Response, next: NextFunction) => {
    const shape = z.object({
      params: schemas.params ?? z.any(),
      query: schemas.query ?? z.any(),
      body: schemas.body ?? z.any(),
    });
    const result = shape.safeParse({ params: req.params, query: req.query, body: req.body });
    if (!result.success) return next(result.error);
    res.locals.input = result.data;
    next();
  };

/** Typed access to validated input inside a controller. */
export function input<P = unknown, Q = unknown, B = unknown>(res: Response) {
  return res.locals.input as { params: P; query: Q; body: B };
}

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
