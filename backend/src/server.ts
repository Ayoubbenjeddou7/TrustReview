import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/database";
import { logger } from "./utils/logger";
import { indexer } from "./chain/indexer/indexer";

const log = logger("server");

async function main() {
  await prisma.$connect();
  const app = createApp();
  const server = app.listen(env.PORT, () => log.info(`API listening on http://localhost:${env.PORT}/api/v1`));

  if (env.INDEXER_ENABLED) {
    indexer.start().catch((err) => log.error("indexer failed to start", err));
  }

  // Expired sign-in messages are useless: clean them up every 10 minutes.
  const cleanup = setInterval(() => {
    prisma.authNonce.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => undefined);
  }, 10 * 60_000);

  const shutdown = async () => {
    log.info("shutting down");
    indexer.stop();
    clearInterval(cleanup);
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  log.error("fatal", err);
  process.exit(1);
});
