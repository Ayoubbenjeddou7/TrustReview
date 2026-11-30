import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import { useWallet } from "./wallet";
import { decodeContractError } from "./contract";
import type { Me } from "./types";

/** Current session (null when signed out). Roles come from the contract, via the backend. */
export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await api.get<Me>("/me");
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: 15_000,
  });
}

/**
 * Sign-in with the wallet: the server sends a one-time message, MetaMask signs it
 * (free, no transaction), the server checks the signature and opens a session.
 */
export function useSignIn() {
  const wallet = useWallet();
  const qc = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = useCallback(async () => {
    setError(null);
    setPending(true);
    try {
      const address = wallet.account ?? (await wallet.connect());
      if (!address) throw new Error("Aucun compte MetaMask sélectionné");
      const { nonce, message } = await api.post<{ nonce: string; message: string }>("/auth/nonce", { address });
      const signature = await (await wallet.getSigner()).signMessage(message);
      const me = await api.post<Me>("/auth/verify", { nonce, signature });
      qc.setQueryData(["me"], me);
      await qc.invalidateQueries();
      return true;
    } catch (err) {
      const d = decodeContractError(err);
      setError(err instanceof ApiError ? err.message : d.message);
      return false;
    } finally {
      setPending(false);
    }
  }, [wallet, qc]);

  return { signIn, pending, error };
}

export function useSignOut() {
  const qc = useQueryClient();
  return useCallback(async () => {
    await api.post("/auth/logout");
    qc.setQueryData(["me"], null);
    await qc.invalidateQueries();
  }, [qc]);
}
