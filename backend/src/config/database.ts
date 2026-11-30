import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

/** Prisma transaction client type, for services that accept either. */
export type Tx = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;
