import type { Log } from "ethers";
import { prisma, type Tx } from "../../config/database";
import { env } from "../../config/env";
import { logger } from "../../utils/logger";
import { contractInterface, provider } from "../provider";
import { loadDeployment, type Deployment } from "../deployment";
import { applyEvent, argsToJson } from "./projections";

const log = logger("indexer");
const BATCH_BLOCKS = 2000;
const LOCK_KEY = 7777; // PostgreSQL advisory lock shared by every indexer run

export type IndexerHealth =
  | { status: "NOT_DEPLOYED" }
  | { status: "OK" | "CHAIN_RESET"; lastBlock: number; head: number | null; contract: string };

/**
 * Event indexer — the ONLY writer of chain-derived data (ARCHITECTURE.md D15).
 *  - polls getLogs from the last processed block (persistent cursor in SyncState)
 *  - writes events + projections + cursor in ONE SQL transaction
 *  - idempotent: unique (chainId, txHash, logIndex); an event already stored is skipped
 *  - recovers missed events by itself (it never depends on the browser announcing a tx)
 *  - detects a restarted Hardhat node (different genesis block / contract code gone)
 */
export class Indexer {
  private timer: NodeJS.Timeout | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private deployment: Deployment | null = null;

  /** Serialize every sync in this process (the DB advisory lock covers other processes). */
  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async start() {
    await this.init();
    const tick = async () => {
      try {
        await this.syncUpTo();
      } catch (err) {
        log.warn(`sync failed: ${(err as Error).message}`);
      } finally {
        this.timer = setTimeout(tick, env.INDEXER_POLL_MS);
      }
    };
    await tick();
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Aligns SyncState with the current deployment. A new contract makes the old projection obsolete. */
  async init() {
    this.deployment = loadDeployment();
    if (!this.deployment) {
      log.warn("No deployment.json: deploy the contract first (npm run demo:reset).");
      return;
    }
    const d = this.deployment;
    const state = await prisma.syncState.findUnique({ where: { id: 1 } });
    if (!state || state.contractAddress !== d.address || state.chainId !== d.chainId || state.genesisHash !== d.genesisHash) {
      if (state) log.warn(`New deployment detected (${d.address}): resetting the projection.`);
      await prisma.$transaction(async (tx) => {
        await resetProjections(tx);
        const data = {
          chainId: d.chainId,
          contractAddress: d.address,
          deployBlock: d.deployBlock,
          genesisHash: d.genesisHash,
          lastBlock: d.deployBlock - 1,
          status: "OK" as const,
        };
        await tx.syncState.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      });
    }
  }

  private async chainLooksSame(d: Deployment): Promise<boolean> {
    const [genesis, code] = await Promise.all([provider.getBlock(0), provider.getCode(d.address)]);
    return !!genesis && genesis.hash === d.genesisHash && code !== "0x";
  }

  /** Process every confirmed block up to `target` (default: safe head). */
  syncUpTo(target?: number): Promise<void> {
    return this.serialize(async () => {
      // A redeploy (npm run demo:reset) rewrites deployment.json: pick it up
      // without restarting the API, and start a fresh projection.
      const fresh = loadDeployment();
      if (!fresh) return;
      if (!this.deployment || fresh.address !== this.deployment.address || fresh.genesisHash !== this.deployment.genesisHash) {
        await this.init();
      }
      const d = this.deployment;
      if (!d) return;

      if (!(await this.chainLooksSame(d))) {
        await prisma.syncState.updateMany({ where: { id: 1, status: { not: "CHAIN_RESET" } }, data: { status: "CHAIN_RESET" } });
        log.warn("Chain reset detected: indexing paused until the contract is redeployed (npm run demo:reset).");
        return;
      }
      await prisma.syncState.updateMany({ where: { id: 1, status: "CHAIN_RESET" }, data: { status: "OK" } });

      const head = await freshBlockNumber();
      const safeHead = head - env.CONFIRMATIONS + 1;
      const end = Math.min(target ?? safeHead, safeHead);

      let state = await prisma.syncState.findUniqueOrThrow({ where: { id: 1 } });
      while (state.lastBlock < end) {
        const from = state.lastBlock + 1;
        const to = Math.min(from + BATCH_BLOCKS - 1, end);
        const logs = await provider.getLogs({ address: d.address, fromBlock: from, toBlock: to });
        await this.processBatch(d, logs, from, to);
        state = await prisma.syncState.findUniqueOrThrow({ where: { id: 1 } });
      }
    });
  }

  private async processBatch(d: Deployment, logs: Log[], from: number, to: number) {
    const timestamps = await blockTimestamps(logs);
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY})`;
        const state = await tx.syncState.findUniqueOrThrow({ where: { id: 1 } });
        if (state.lastBlock >= to) return; // another run already processed this range
        if (state.lastBlock !== from - 1) throw new Error("Cursor moved during sync, retrying");
        await applyLogs(tx, d, logs, timestamps, false);
        await tx.syncState.update({ where: { id: 1 }, data: { lastBlock: to } });
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  }

  /**
   * Wipe the whole projection and replay every event from the deployment block,
   * in ONE SQL transaction under the advisory lock. Off-chain data that does not
   * depend on the projection (sessions) is kept.
   */
  rebuild(): Promise<number> {
    return this.serialize(async () => {
      const d = loadDeployment();
      if (!d) throw new Error("No deployment");
      this.deployment = d;
      const head = (await freshBlockNumber()) - env.CONFIRMATIONS + 1;
      const logs: Log[] = [];
      for (let from = d.deployBlock; from <= head; from += BATCH_BLOCKS) {
        logs.push(...(await provider.getLogs({ address: d.address, fromBlock: from, toBlock: Math.min(from + BATCH_BLOCKS - 1, head) })));
      }
      const timestamps = await blockTimestamps(logs);
      await prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_KEY})`;
          await resetKeepingOffChain(tx, () => applyLogs(tx, d, logs, timestamps, true));
          await tx.syncState.update({ where: { id: 1 }, data: { lastBlock: head, status: "OK" } });
        },
        { timeout: 120_000, maxWait: 10_000 },
      );
      log.info(`Rebuild complete up to block ${head} (${logs.length} events)`);
      return logs.length;
    });
  }

  async health(): Promise<IndexerHealth> {
    const state = await prisma.syncState.findUnique({ where: { id: 1 } });
    if (!state) return { status: "NOT_DEPLOYED" };
    let head: number | null = null;
    try {
      head = await provider.getBlockNumber();
    } catch {
      head = null;
    }
    return { status: state.status === "CHAIN_RESET" ? "CHAIN_RESET" : "OK", lastBlock: state.lastBlock, head, contract: state.contractAddress };
  }
}

/**
 * ethers caches getBlockNumber() for up to one polling interval. The indexer
 * must see a block the instant it is mined (a user just announced it), so it
 * asks the node directly.
 */
async function freshBlockNumber(): Promise<number> {
  return Number(await provider.send("eth_blockNumber", []));
}

async function blockTimestamps(logs: Log[]) {
  const timestamps = new Map<number, Date>();
  for (const bn of new Set(logs.map((l) => l.blockNumber))) {
    const block = await provider.getBlock(bn);
    timestamps.set(bn, new Date(Number(block!.timestamp) * 1000));
  }
  return timestamps;
}

/** Apply decoded logs in chain order. Idempotent: an event already stored is skipped. */
async function applyLogs(tx: Tx, d: Deployment, logs: Log[], timestamps: Map<number, Date>, replaying: boolean) {
  const sorted = [...logs].sort((x, y) => x.blockNumber - y.blockNumber || x.index - y.index);
  for (const raw of sorted) {
    if (raw.address.toLowerCase() !== d.address) continue;
    const parsed = contractInterface.parseLog({ topics: [...raw.topics], data: raw.data });
    if (!parsed) continue;

    const key = { chainId_txHash_logIndex: { chainId: d.chainId, txHash: raw.transactionHash, logIndex: raw.index } };
    if (await tx.chainEvent.findUnique({ where: key })) continue;

    const blockTimestamp = timestamps.get(raw.blockNumber)!;
    await applyEvent({ tx, deployment: d, txHash: raw.transactionHash, blockTimestamp, replaying }, parsed);
    await tx.chainEvent.create({
      data: {
        chainId: d.chainId,
        txHash: raw.transactionHash,
        logIndex: raw.index,
        blockNumber: raw.blockNumber,
        blockTimestamp,
        eventName: parsed.name,
        args: argsToJson(parsed) as object,
      },
    });
  }
}

/**
 * Removes everything the indexer owns. Deleting shops cascades to products,
 * purchases, reviews, votes, and to the off-chain data attached to them
 * (profiles, reports): on a NEW deployment, shop ids are reused, so that
 * data no longer belongs to the same shops.
 */
export async function resetProjections(tx: Tx) {
  await tx.chainEvent.deleteMany({});
  await tx.shop.deleteMany({});
  await tx.notification.deleteMany({});
}

/**
 * Rebuild of the SAME deployment: wipe and replay, but keep the off-chain data
 * attached to shops and reviews (descriptions, logos, reports, notifications).
 */
async function resetKeepingOffChain(tx: Tx, replay: () => Promise<void>) {
  const profiles = await tx.shopProfile.findMany();
  const reports = await tx.report.findMany();
  await tx.chainEvent.deleteMany({});
  await tx.shop.deleteMany({});
  await replay();
  for (const p of profiles) {
    if (await tx.shop.findUnique({ where: { id: p.shopId } })) {
      await tx.shopProfile.create({ data: { shopId: p.shopId, description: p.description, logoKey: p.logoKey, logoMime: p.logoMime } });
    }
  }
  for (const r of reports) {
    if (await tx.review.findUnique({ where: { id: r.reviewId } })) await tx.report.create({ data: r });
  }
}

export const indexer = new Indexer();
