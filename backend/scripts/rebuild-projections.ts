import { prisma } from "../src/config/database";
import { indexer } from "../src/chain/indexer/indexer";

/**
 * Rebuilds the whole database projection from the blockchain events.
 * Proof that the database is only a copy: delete or tamper with it, run this,
 * and everything comes back exactly as the contract says.
 */
async function main() {
  await indexer.init();
  const events = await indexer.rebuild();
  console.log(`Projection rebuilt from ${events} contract events.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
