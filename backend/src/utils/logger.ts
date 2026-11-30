import { env } from "../config/env";

type Level = "debug" | "info" | "warn" | "error";

function log(level: Level, scope: string, message: string, extra?: unknown) {
  if (env.NODE_ENV === "test" && level !== "error") return;
  const line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} [${scope}] ${message}`;
  const out = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (extra !== undefined) out(line, extra);
  else out(line);
}

export const logger = (scope: string) => ({
  debug: (m: string, e?: unknown) => log("debug", scope, m, e),
  info: (m: string, e?: unknown) => log("info", scope, m, e),
  warn: (m: string, e?: unknown) => log("warn", scope, m, e),
  error: (m: string, e?: unknown) => log("error", scope, m, e),
});
