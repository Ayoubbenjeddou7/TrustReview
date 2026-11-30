import { Contract, Interface, JsonRpcProvider, Network } from "ethers";
import { env } from "../config/env";
import { unavailable } from "../utils/errors";
import { contractAbi, loadDeployment, type Deployment } from "./deployment";

/**
 * Read-only access to the chain. The backend never sends transactions:
 * it has no key at all. Every state change is signed by a user in MetaMask.
 */
export const provider = new JsonRpcProvider(env.RPC_URL, Network.from(env.CHAIN_ID), {
  staticNetwork: true,
  polling: true,
  pollingInterval: 1000,
});

export const contractInterface = new Interface(contractAbi);

let cached: { deployment: Deployment; contract: Contract } | null = null;

/** Returns the deployed contract, or throws 503 if it was never deployed. */
export function getContract(): { deployment: Deployment; contract: Contract } {
  const deployment = loadDeployment();
  if (!deployment) throw unavailable("NOT_DEPLOYED", "Le contrat n'est pas encore déployé");
  if (deployment.chainId !== env.CHAIN_ID) {
    throw unavailable("WRONG_NETWORK", `Déploiement pour la chaîne ${deployment.chainId}, le serveur attend ${env.CHAIN_ID}`);
  }
  if (!cached || cached.deployment.address !== deployment.address) {
    cached = { deployment, contract: new Contract(deployment.address, contractInterface, provider) };
  }
  return cached;
}

/** Solidity enum order (TrustReview.sol) -> database enum names. */
export const SHOP_STATUS = [null, "PENDING", "ACTIVE", "SUSPENDED", "REJECTED"] as const;
export const TARGET = ["REVIEW", "REPLY"] as const;
export const HIDE_REASON = [null, "ABUSE", "PERSONAL_DATA", "SPAM", "OFF_TOPIC"] as const;

export type TargetName = (typeof TARGET)[number];
export type HideReasonName = Exclude<(typeof HIDE_REASON)[number], null>;

export interface OnChainReview {
  purchaseId: number;
  shopId: number;
  author: string;
  rating: number;
  version: number;
  originalRating: number;
  createdAt: number;
  editedAt: number;
  repliedAt: number;
  comment: string;
  originalComment: string;
  reply: string;
  hidden: boolean;
  hideReason: HideReasonName | null;
  replyHidden: boolean;
  replyHideReason: HideReasonName | null;
}

/** Reads a review and its moderation state directly from the contract. */
export async function readReview(reviewId: number): Promise<OnChainReview> {
  const { contract } = getContract();
  const [r, mReview, mReply] = await Promise.all([
    contract.getReview(reviewId),
    contract.getModeration(reviewId, 0),
    contract.getModeration(reviewId, 1),
  ]);
  return {
    purchaseId: Number(r.purchaseId),
    shopId: Number(r.shopId),
    author: r.author.toLowerCase(),
    rating: Number(r.rating),
    version: Number(r.version),
    originalRating: Number(r.originalRating),
    createdAt: Number(r.createdAt),
    editedAt: Number(r.editedAt),
    repliedAt: Number(r.repliedAt),
    comment: r.comment,
    originalComment: r.originalComment,
    reply: r.reply,
    hidden: mReview.hidden,
    hideReason: mReview.hidden ? HIDE_REASON[Number(mReview.reason)] : null,
    replyHidden: mReply.hidden,
    replyHideReason: mReply.hidden ? HIDE_REASON[Number(mReply.reason)] : null,
  };
}

/** Roles are always read from the chain, never from the session or the database. */
export async function readRoles(address: string) {
  const { contract } = getContract();
  const [owner, isModerator] = await Promise.all([contract.owner(), contract.isModerator(address)]);
  return { isAdmin: owner.toLowerCase() === address.toLowerCase(), isModerator: Boolean(isModerator) };
}
