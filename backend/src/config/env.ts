import "dotenv/config";
import { z } from "zod";

/**
 * All configuration comes from environment variables, validated at startup.
 * The process refuses to start with a missing or malformed value.
 * Note: there is deliberately NO private key here. The server cannot sign
 * any blockchain transaction.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4100),
  DATABASE_URL: z.string().url(),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:5174"),

  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(8),

  RPC_URL: z.string().url().default("http://127.0.0.1:8545"),
  CHAIN_ID: z.coerce.number().int().positive().default(31337),
  CONFIRMATIONS: z.coerce.number().int().min(1).default(1),

  STORAGE_DIR: z.string().default("storage"),
  MAX_LOGO_MB: z.coerce.number().positive().default(2),

  INDEXER_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  INDEXER_POLL_MS: z.coerce.number().int().positive().default(2000),
  DEPLOYMENT_FILE: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const env = parsed.data;
export const isTest = env.NODE_ENV === "test";
