import { Contract, Interface, JsonRpcProvider } from "ethers";
import abi from "./contract/abi.json";
import localDeployment from "./contract/deployment.json";

/**
 * ABI and address written here by blockchain/scripts/deploy.ts.
 * The frontend keeps its OWN copy of the contract address, so the
 * verification page does not have to trust our backend for it.
 */
export const contractAbi = abi;
export const contractInterface = new Interface(abi);
export const LOCAL_DEPLOYMENT = localDeployment as { address: string; chainId: number; deployBlock: number };

const readProviders = new Map<string, JsonRpcProvider>();

/** Read-only RPC access that goes through NEITHER our backend NOR MetaMask. */
export function readProvider(rpcUrl: string, chainId: number) {
  const key = `${rpcUrl}|${chainId}`;
  if (!readProviders.has(key)) readProviders.set(key, new JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true }));
  return readProviders.get(key)!;
}

export function readContract(rpcUrl: string, chainId: number, address = LOCAL_DEPLOYMENT.address) {
  return new Contract(address, contractAbi, readProvider(rpcUrl, chainId));
}

/** Plain-language explanation of every custom error of TrustReview.sol. */
export const CONTRACT_ERRORS: Record<string, string> = {
  InvalidModerators: "Liste de modérateurs invalide.",
  InvalidText: "Texte vide ou trop long (500 octets maximum pour un avis).",
  InvalidPrice: "Le prix doit être supérieur à zéro.",
  InvalidRating: "La note doit être comprise entre 1 et 5.",
  InvalidReason: "Une raison de masquage est obligatoire.",
  InvalidAddress: "Adresse invalide.",
  ShopNotFound: "Ce commerce n'existe pas dans le contrat.",
  ProductNotFound: "Ce produit n'existe pas dans le contrat.",
  PurchaseNotFound: "Cet achat n'existe pas dans le contrat.",
  ReviewNotFound: "Cet avis n'existe pas dans le contrat.",
  WrongShopStatus: "Le commerce n'est pas dans un état qui permet cette action.",
  NotShopOwner: "Seul le propriétaire du commerce peut faire cela.",
  ProductInactive: "Ce produit n'est plus en vente.",
  SelfPurchase: "Un commerçant ne peut pas acheter dans son propre commerce (et donc pas s'auto-noter).",
  WrongAmount: "Le montant envoyé ne correspond pas exactement au prix.",
  AlreadyRefunded: "Cet achat a déjà été remboursé.",
  RefundWindowClosed: "Le délai de remboursement (30 jours) est dépassé.",
  InsufficientBalance: "Solde du commerçant insuffisant pour rembourser : ajoutez la différence.",
  NotBuyer: "Seul l'acheteur de cet achat peut laisser un avis : pas d'avis sans achat.",
  AlreadyReviewed: "Cet achat a déjà reçu un avis (un seul avis par achat).",
  ReviewWindowClosed: "Le délai pour laisser un avis (90 jours après l'achat) est dépassé.",
  ReviewCooldown: "Vous avez déjà noté ce commerce il y a moins de 30 jours.",
  NotAuthor: "Seul l'auteur de l'avis peut le modifier.",
  AlreadyEdited: "Un avis ne peut être modifié qu'une seule fois.",
  EditWindowClosed: "Le délai de modification (7 jours) est dépassé.",
  ContentIsHidden: "Un avis masqué par la modération ne peut pas être modifié.",
  AlreadyReplied: "Le commerçant a déjà répondu à cet avis.",
  NoReply: "Cet avis n'a pas de réponse.",
  NotModerator: "Seuls les trois modérateurs fixés dans le contrat peuvent voter.",
  ConflictOfInterest: "Un modérateur ne peut pas voter sur son propre avis ni sur son propre commerce.",
  AlreadyInState: "Ce contenu est déjà dans cet état.",
  AlreadyVoted: "Vous avez déjà voté sur ce contenu.",
  NothingToWithdraw: "Rien à retirer pour ce wallet.",
  TransferFailed: "Le transfert a échoué.",
  RenounceDisabled: "L'administrateur ne peut pas renoncer à son rôle.",
  OwnableUnauthorizedAccount: "Réservé à l'administrateur du contrat.",
  ReentrancyGuardReentrantCall: "Appel réentrant refusé.",
};

export type DecodedError =
  | { kind: "rejected"; message: string }
  | { kind: "reverted"; name: string; message: string }
  | { kind: "failed"; message: string };

/** Finds revert data anywhere inside an ethers / MetaMask error object. */
function findRevertData(err: unknown, depth = 0): string | null {
  if (!err || typeof err !== "object" || depth > 6) return null;
  const o = err as Record<string, unknown>;
  for (const key of ["data", "error", "info", "revert", "cause", "originalError"]) {
    const v = o[key];
    if (typeof v === "string" && /^0x[0-9a-fA-F]{8}/.test(v)) return v;
    const nested = findRevertData(v, depth + 1);
    if (nested) return nested;
  }
  return null;
}

export function decodeContractError(err: unknown): DecodedError {
  const e = err as { code?: unknown; shortMessage?: string; message?: string; revert?: { name?: string }; info?: { error?: { code?: number } } };
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001 || e?.info?.error?.code === 4001) {
    return { kind: "rejected", message: "Vous avez refusé la demande dans votre wallet." };
  }
  let name = e?.revert?.name;
  if (!name) {
    const data = findRevertData(err);
    if (data) {
      try {
        name = contractInterface.parseError(data)?.name;
      } catch {
        /* not one of our errors */
      }
    }
  }
  if (name) return { kind: "reverted", name, message: CONTRACT_ERRORS[name] ?? name };

  // Wallet-side problems that ethers reports as "could not coalesce error":
  // explain them instead of showing the raw message.
  const text = collectMessages(err).join(" ");
  if (/nonce too (high|low)|invalid nonce|nonce has already been used/i.test(text)) {
    return {
      kind: "failed",
      message:
        "MetaMask a gardé l'historique d'une ancienne blockchain locale (numéro de transaction, ou nonce, décalé). Dans MetaMask : Paramètres, puis la loupe, cherchez « Clear activity tab data » (selon la version : Avancé ou Developer tools), pour ce compte, puis réessayez.",
    };
  }
  if (/insufficient funds/i.test(text)) {
    return { kind: "failed", message: "Solde insuffisant sur ce compte pour payer le montant et le gas." };
  }
  if (/failed to fetch|ECONNREFUSED|network error|could not detect network/i.test(text)) {
    return { kind: "failed", message: "Le nœud blockchain local ne répond pas. Vérifiez que « npm run chain » tourne et que MetaMask est sur le réseau Hardhat Local." };
  }
  return { kind: "failed", message: e?.shortMessage ?? e?.message ?? "La transaction a échoué." };
}

/** Every message string nested in an ethers / MetaMask error (the useful one is often deep inside). */
function collectMessages(err: unknown, depth = 0, out: string[] = []): string[] {
  if (!err || typeof err !== "object" || depth > 6) return out;
  const o = err as Record<string, unknown>;
  for (const key of ["message", "shortMessage", "reason"]) if (typeof o[key] === "string") out.push(o[key] as string);
  for (const key of ["error", "info", "cause", "data", "payload", "originalError"]) collectMessages(o[key], depth + 1, out);
  return out;
}
