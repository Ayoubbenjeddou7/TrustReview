import { useCallback, useState } from "react";
import { Contract, type ContractTransactionReceipt, type ContractTransactionResponse, type Overrides } from "ethers";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import { CONTRACT_ERRORS, contractAbi, contractInterface, decodeContractError, readProvider } from "./contract";
import { useWallet } from "./wallet";
import { announceConfirmed } from "@/components/TxToaster";

/**
 * One state machine for every on-chain action. The UI never assumes success
 * because a hash was returned: it waits for the mined receipt, then tells the
 * backend, whose indexer updates the database.
 */
export type TxPhase =
  | { phase: "idle" }
  | { phase: "signing" }
  | { phase: "pending"; hash: string }
  | { phase: "recording"; hash: string }
  | { phase: "confirmed"; hash: string; note?: string }
  | { phase: "rejected"; message: string }
  | { phase: "reverted"; hash?: string; name: string; message: string; note?: string }
  | { phase: "failed"; message: string; hash?: string };

export interface RunOptions {
  /** Shown in the confirmation toast, e.g. "Avis publié". */
  label: string;
  send: (contract: Contract, overrides: Overrides) => Promise<ContractTransactionResponse>;
  /**
   * Skip MetaMask's gas estimation so that a transaction the contract will
   * refuse is still mined (demo of a rejected scenario, with a real tx hash).
   */
  force?: boolean;
}

export function useChainTx() {
  const wallet = useWallet();
  const qc = useQueryClient();
  const [state, setState] = useState<TxPhase>({ phase: "idle" });
  const reset = useCallback(() => setState({ phase: "idle" }), []);

  const run = useCallback(
    async (opts: RunOptions): Promise<ContractTransactionReceipt | null> => {
      const cfg = wallet.config;
      if (!cfg) {
        setState({ phase: "failed", message: "Le contrat n'est pas déployé ou l'API est injoignable." });
        return null;
      }
      if (!wallet.installed) {
        setState({ phase: "failed", message: "MetaMask est nécessaire pour signer cette transaction." });
        return null;
      }
      try {
        if (!wallet.account) await wallet.connect();
        if (wallet.wrongNetwork) await wallet.switchNetwork();
      } catch (err) {
        setState({ phase: "failed", message: decodeContractError(err).message });
        return null;
      }

      setState({ phase: "signing" });
      let tx: ContractTransactionResponse;
      try {
        const contract = new Contract(cfg.contract, contractAbi, await wallet.getSigner());
        tx = await opts.send(contract, opts.force ? { gasLimit: 600_000n } : {});
      } catch (err) {
        const d = decodeContractError(err);
        setState(d.kind === "rejected" ? { phase: "rejected", message: d.message } : d.kind === "reverted" ? { phase: "reverted", name: d.name, message: d.message } : { phase: "failed", message: d.message });
        return null;
      }

      setState({ phase: "pending", hash: tx.hash });
      let receipt: ContractTransactionReceipt | null = null;
      let reverted: { name: string; message: string } | null = null;
      try {
        receipt = await tx.wait();
        if (!receipt || receipt.status !== 1) throw new Error("reverted");
      } catch {
        reverted = await replayRevert(cfg.rpcUrl, cfg.chainId, tx);
      }

      setState({ phase: "recording", hash: tx.hash });
      let note: string | undefined;
      if (!reverted) {
        try {
          await api.post("/transactions", { txHash: tx.hash });
        } catch (err) {
          note =
            err instanceof ApiError && err.status === 403
              ? "Transaction envoyée par un autre wallet que votre session : l'indexeur la prendra en compte dans quelques secondes."
              : "La plateforme n'a pas pu être prévenue ; l'indexeur retrouvera la transaction seul.";
        }
      }
      await qc.invalidateQueries();

      if (reverted) {
        setState({ phase: "reverted", hash: tx.hash, ...reverted });
        return null;
      }
      setState({ phase: "confirmed", hash: tx.hash, note });
      announceConfirmed(opts.label, tx.hash);
      return receipt;
    },
    [wallet, qc],
  );

  return { state, run, reset, busy: state.phase === "signing" || state.phase === "pending" || state.phase === "recording" };
}

/** Re-executes a mined, reverted call to read the contract's own error name. */
async function replayRevert(rpcUrl: string, chainId: number, tx: ContractTransactionResponse) {
  const generic = { name: "Reverted", message: "Le contrat a refusé la transaction." };
  try {
    const provider = readProvider(rpcUrl, chainId);
    const receipt = await provider.getTransactionReceipt(tx.hash);
    await provider.call({ to: tx.to, from: tx.from, data: tx.data, value: tx.value, blockTag: (receipt?.blockNumber ?? 1) - 1 });
    return generic;
  } catch (err) {
    const d = decodeContractError(err);
    if (d.kind === "reverted") return { name: d.name, message: d.message };
    const data = (err as { data?: string }).data;
    const parsed = data ? contractInterface.parseError(data) : null;
    return parsed ? { name: parsed.name, message: CONTRACT_ERRORS[parsed.name] ?? parsed.name } : generic;
  }
}

/** Reads an id from a mined receipt, e.g. purchaseId from the Purchased event. */
export function eventArg(receipt: ContractTransactionReceipt | null, event: string, arg: string): number | null {
  if (!receipt) return null;
  for (const log of receipt.logs) {
    try {
      const parsed = contractInterface.parseLog({ topics: [...log.topics], data: log.data });
      if (parsed?.name === event) return Number(parsed.args[arg]);
    } catch {
      /* other contract */
    }
  }
  return null;
}
