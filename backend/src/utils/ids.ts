import { randomBytes } from "crypto";

/** Random, unguessable identifier (128 bits, URL-safe). */
export const newId = () => randomBytes(16).toString("base64url");

/** Normalised (lowercase) Ethereum address used everywhere in the database. */
export const addr = (a: string) => a.toLowerCase();
