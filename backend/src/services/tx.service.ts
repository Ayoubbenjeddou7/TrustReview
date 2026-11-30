import { prisma } from "../config/database";
import { getContract, provider } from "../chain/provider";
import { indexer } from "../chain/indexer/indexer";
import { iso } from "../dto";
import { badRequest, forbidden } from "../utils/errors";

/**
 * The browser announces a transaction it just sent so the page updates at once.
 * This endpoint writes NOTHING itself: it checks that the transaction targets
 * our contract and was sent by the signed-in wallet, then asks the indexer to
 * sync up to its block. If the browser never calls it, the indexer still finds
 * the event on its next poll.
 */
export async function announce(txHash: string, address: string) {
  const { deployment } = getContract();
  const receipt = await provider.waitForTransaction(txHash, 1, 20_000).catch(() => null);
  if (!receipt) return { status: "PENDING" as const };

  if (receipt.to?.toLowerCase() !== deployment.address) throw badRequest("WRONG_CONTRACT", "Cette transaction ne concerne pas TrustReview");
  if (receipt.from.toLowerCase() !== address) throw forbidden("Cette transaction a été envoyée par un autre wallet");

  if (receipt.status === 1) await indexer.syncUpTo(receipt.blockNumber);
  return { status: receipt.status === 1 ? ("SUCCESS" as const) : ("REVERTED" as const), blockNumber: receipt.blockNumber };
}

export async function listNotifications(address: string) {
  const rows = await prisma.notification.findMany({ where: { address }, orderBy: { createdAt: "desc" }, take: 50 });
  return rows.map((n) => ({ id: n.id, kind: n.kind, message: n.message, link: n.link, createdAt: iso(n.createdAt), read: n.readAt !== null }));
}

export async function markRead(address: string, id?: string) {
  await prisma.notification.updateMany({ where: { address, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
}
