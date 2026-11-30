import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { BrowserProvider, type Eip1193Provider, type JsonRpcSigner } from "ethers";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { AppConfig } from "./types";

/**
 * MetaMask integration (ethers v6). The private key never leaves the wallet:
 * the app only asks MetaMask to sign a message (sign-in) or a transaction.
 */
type Ethereum = Eip1193Provider & {
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, cb: (...args: unknown[]) => void) => void;
};

declare global {
  interface Window {
    ethereum?: Ethereum;
  }
}

interface WalletState {
  installed: boolean;
  account: string | null; // lowercase
  chainId: number | null;
  connecting: boolean;
  config: AppConfig | undefined;
  wrongNetwork: boolean;
  connect: () => Promise<string | null>;
  switchNetwork: () => Promise<void>;
  getSigner: () => Promise<JsonRpcSigner>;
}

const WalletContext = createContext<WalletState | null>(null);

export function useConfig() {
  return useQuery({ queryKey: ["config"], queryFn: () => api.get<AppConfig>("/config"), staleTime: 60_000 });
}

export function WalletProvider({ children }: { children: ReactNode }) {
  // Some wallets inject window.ethereum after the page loaded and then fire
  // "ethereum#initialized" (MetaMask's documented detection pattern).
  const [eth, setEth] = useState<Ethereum | undefined>(() => (typeof window !== "undefined" ? window.ethereum : undefined));
  useEffect(() => {
    if (eth) return;
    const onInit = () => setEth(window.ethereum);
    window.addEventListener("ethereum#initialized", onInit, { once: true });
    const t = setTimeout(onInit, 3000);
    return () => {
      window.removeEventListener("ethereum#initialized", onInit);
      clearTimeout(t);
    };
  }, [eth]);

  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const { data: config } = useConfig();

  // Silent restore (no popup) + follow account / network changes.
  useEffect(() => {
    if (!eth) return;
    const onAccounts = (...args: unknown[]) => setAccount((args[0] as string[])[0]?.toLowerCase() ?? null);
    const onChain = (...args: unknown[]) => setChainId(Number.parseInt(String(args[0]), 16));
    eth.request({ method: "eth_accounts" }).then((a) => onAccounts(a)).catch(() => undefined);
    eth.request({ method: "eth_chainId" }).then(onChain).catch(() => undefined);
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, [eth]);

  const connect = useCallback(async () => {
    if (!eth) return null;
    setConnecting(true);
    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const a = accounts[0]?.toLowerCase() ?? null;
      setAccount(a);
      setChainId(Number.parseInt(String(await eth.request({ method: "eth_chainId" })), 16));
      return a;
    } finally {
      setConnecting(false);
    }
  }, [eth]);

  const switchNetwork = useCallback(async () => {
    if (!eth || !config) return;
    const hex = `0x${config.chainId.toString(16)}`;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (err) {
      if ((err as { code?: number }).code === 4902) {
        await eth.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: hex, chainName: "Hardhat Local (TrustReview)", rpcUrls: [config.rpcUrl], nativeCurrency: { name: "Test Ether", symbol: "ETH", decimals: 18 } }],
        });
      } else throw err;
    }
  }, [eth, config]);

  const getSigner = useCallback(async () => {
    if (!eth) throw new Error("MetaMask n'est pas installé");
    return new BrowserProvider(eth).getSigner();
  }, [eth]);

  const value = useMemo<WalletState>(
    () => ({
      installed: !!eth,
      account,
      chainId,
      connecting,
      config,
      wrongNetwork: !!config && chainId !== null && chainId !== config.chainId,
      connect,
      switchNetwork,
      getSigner,
    }),
    [eth, account, chainId, connecting, config, connect, switchNetwork, getSigner],
  );
  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}
