import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { RULES } from "../config/rules";
import { productDto, shopDto } from "../dto";
import { badRequest, forbidden, notFound } from "../utils/errors";
import { newId } from "../utils/ids";

const PUBLIC_STATUSES = ["ACTIVE", "SUSPENDED"] as const;

export interface ShopQuery {
  q?: string;
  category?: string;
  city?: string;
  sort: "rating" | "reviews" | "recent";
  page: number;
  pageSize: number;
}

/** Public list: active and suspended shops (a suspension never hides reviews). */
export async function listShops(query: ShopQuery) {
  const where: Prisma.Sql[] = [Prisma.sql`status IN ('ACTIVE', 'SUSPENDED')`];
  if (query.q) where.push(Prisma.sql`(name ILIKE ${"%" + query.q + "%"} OR category ILIKE ${"%" + query.q + "%"})`);
  if (query.category) where.push(Prisma.sql`category = ${query.category}`);
  if (query.city) where.push(Prisma.sql`city = ${query.city}`);
  const whereSql = Prisma.join(where, " AND ");

  // Sorting by average needs a computed column: done in SQL, not in JavaScript.
  const order = {
    rating: Prisma.sql`CASE WHEN "visibleCount" > 0 THEN "ratingSum"::float / "visibleCount" ELSE 0 END DESC, "visibleCount" DESC`,
    reviews: Prisma.sql`"visibleCount" DESC`,
    recent: Prisma.sql`"createdAt" DESC`,
  }[query.sort];

  const offset = (query.page - 1) * query.pageSize;
  const [rows, countRows] = await Promise.all([
    prisma.$queryRaw<{ id: number }[]>`SELECT id FROM "Shop" WHERE ${whereSql} ORDER BY ${order}, id ASC LIMIT ${query.pageSize} OFFSET ${offset}`,
    prisma.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count FROM "Shop" WHERE ${whereSql}`,
  ]);
  const ids = rows.map((r) => r.id);
  const shops = await prisma.shop.findMany({ where: { id: { in: ids } }, include: { profile: true } });
  const byId = new Map(shops.map((s) => [s.id, s]));
  return {
    items: ids.map((id) => shopDto(byId.get(id)!)),
    total: Number(countRows[0]?.count ?? 0),
    page: query.page,
    pageSize: query.pageSize,
  };
}

/** Values for the search filters. */
export async function shopFilters() {
  const shops = await prisma.shop.findMany({
    where: { status: { in: [...PUBLIC_STATUSES] } },
    select: { category: true, city: true },
  });
  const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, "fr"));
  return { categories: uniq(shops.map((s) => s.category)), cities: uniq(shops.map((s) => s.city)) };
}

/** A pending or rejected shop is only visible to its owner (and in the admin space). */
export async function getShop(id: number, viewer?: string) {
  const shop = await prisma.shop.findUnique({
    where: { id },
    include: { profile: true, products: { orderBy: { id: "asc" } } },
  });
  if (!shop) throw notFound("Commerce");
  const isPublic = (PUBLIC_STATUSES as readonly string[]).includes(shop.status);
  if (!isPublic && shop.owner !== viewer) throw notFound("Commerce");
  return { ...shopDto(shop), products: shop.products.filter((p) => p.active || shop.owner === viewer).map(productDto) };
}

async function ownedShop(id: number, address: string) {
  const shop = await prisma.shop.findUnique({ where: { id } });
  if (!shop) throw notFound("Commerce");
  if (shop.owner !== address) throw forbidden("Ce commerce ne vous appartient pas");
  return shop;
}

export async function updateProfile(id: number, address: string, description: string) {
  await ownedShop(id, address);
  await prisma.shopProfile.upsert({ where: { shopId: id }, create: { shopId: id, description }, update: { description } });
}

/** Real type check from the first bytes; the client's Content-Type is ignored. */
function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: "image/png", ext: "png" };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

const logoDir = () => path.resolve(env.STORAGE_DIR, "logos");

export async function saveLogo(id: number, address: string, file: Express.Multer.File | undefined) {
  await ownedShop(id, address);
  if (!file) throw badRequest("NO_FILE", "Aucune image reçue");
  const type = sniffImage(file.buffer);
  if (!type) throw badRequest("UNSUPPORTED_TYPE", "Formats acceptés : PNG, JPEG, WebP");
  await mkdir(logoDir(), { recursive: true });
  const key = `${newId()}.${type.ext}`; // random name: never derived from user input
  await writeFile(path.join(logoDir(), key), file.buffer);
  await prisma.shopProfile.upsert({
    where: { shopId: id },
    create: { shopId: id, logoKey: key, logoMime: type.mime },
    update: { logoKey: key, logoMime: type.mime },
  });
}

export async function readLogo(id: number) {
  const profile = await prisma.shopProfile.findUnique({ where: { shopId: id } });
  if (!profile?.logoKey || !profile.logoMime) throw notFound("Logo");
  // The key is generated by us (random + known extension), so it cannot escape the folder.
  return { data: await readFile(path.join(logoDir(), path.basename(profile.logoKey))), mime: profile.logoMime };
}

/** Statistics computed from the indexed chain data (visible reviews only for ratings). */
export async function shopStats(id: number) {
  const shop = await prisma.shop.findUnique({ where: { id } });
  if (!shop || !(PUBLIC_STATUSES as readonly string[]).includes(shop.status)) throw notFound("Commerce");

  const [reviews, purchases, refunds] = await Promise.all([
    prisma.review.findMany({ where: { shopId: id }, select: { rating: true, hidden: true, createdAt: true, reply: true, version: true } }),
    prisma.purchase.count({ where: { shopId: id } }),
    prisma.purchase.count({ where: { shopId: id, refunded: true } }),
  ]);
  const visible = reviews.filter((r) => !r.hidden);

  const distribution = [1, 2, 3, 4, 5].map((stars) => ({ stars, count: visible.filter((r) => r.rating === stars).length }));

  // Last 6 calendar months, oldest first.
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const inMonth = visible.filter((r) => r.createdAt.getFullYear() === d.getFullYear() && r.createdAt.getMonth() === d.getMonth());
    return {
      month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      count: inMonth.length,
      average: inMonth.length ? Math.round((inMonth.reduce((s, r) => s + r.rating, 0) / inMonth.length) * 10) / 10 : null,
    };
  });

  return {
    shopId: id,
    distribution,
    months,
    totalReviews: reviews.length,
    visibleReviews: visible.length,
    hiddenReviews: reviews.length - visible.length,
    editedReviews: reviews.filter((r) => r.version > 1).length,
    responseRate: reviews.length ? Math.round((reviews.filter((r) => r.reply !== null).length / reviews.length) * 100) : null,
    purchases,
    refunds,
    reviewRate: purchases ? Math.round((reviews.length / purchases) * 100) : null,
    feePercent: RULES.feeBps / 100,
  };
}
