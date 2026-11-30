import { existsSync, readFileSync, writeFileSync } from "fs";
import { randomBytes } from "crypto";
import path from "path";
import { fileURLToPath } from "url";

/**
 * Creates backend/.env (from .env.example) with a fresh session secret.
 * The backend needs no blockchain key at all.
 * Run once after cloning. Re-running keeps the existing secret.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(here, "..");
const target = path.join(backendDir, ".env");

let env = existsSync(target) ? readFileSync(target, "utf8") : readFileSync(path.join(backendDir, ".env.example"), "utf8");
const current = /^JWT_SECRET=(.*)$/m.exec(env)?.[1]?.trim() ?? "";
if (!current || current.startsWith("change-me")) {
  env = env.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(48).toString("hex")}`);
}
writeFileSync(target, env);
console.log("backend/.env ready (session secret generated; never commit this file)");
