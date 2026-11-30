import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Bell, LogOut, ShieldCheck, Wallet } from "lucide-react";
import { useMe, useSignIn, useSignOut } from "@/lib/auth";
import { useWallet } from "@/lib/wallet";
import { shortAddress } from "@/lib/format";
import { TxToaster } from "./TxToaster";
import { Button, Notice, Spinner, cx } from "./ui";

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2" aria-label="TrustReview, accueil">
      <img src="/favicon.svg" alt="" className="size-7" />
      <span className="font-serif text-[19px] font-semibold tracking-tight">TrustReview</span>
    </Link>
  );
}

function Nav() {
  const { data: me } = useMe();
  const links: { to: string; label: string; show: boolean }[] = [
    { to: "/commerces", label: "Commerces", show: true },
    { to: "/mes-achats", label: "Mes achats", show: !!me },
    { to: "/commercant", label: "Espace commerçant", show: !!me },
    { to: "/moderation", label: "Modération", show: !!me?.isModerator },
    { to: "/admin", label: "Administration", show: !!me?.isAdmin },
    { to: "/verifier", label: "Vérifier un avis", show: true },
  ];
  return (
    <nav className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Navigation principale">
      {links
        .filter((l) => l.show)
        .map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            className={({ isActive }) => cx("whitespace-nowrap rounded-md px-2.5 py-1.5 text-[14px] transition-colors", isActive ? "bg-sunken font-medium text-ink" : "text-muted hover:text-ink")}
          >
            {l.label}
          </NavLink>
        ))}
    </nav>
  );
}

function Session() {
  const w = useWallet();
  const { data: me } = useMe();
  const { signIn, pending, error } = useSignIn();
  const signOut = useSignOut();

  if (!w.installed) {
    return (
      <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-[13px] text-muted hover:text-ink">
        <Wallet className="size-4" /> Installer MetaMask
      </a>
    );
  }
  if (!me) {
    return (
      <div className="flex flex-col items-end">
        <Button onClick={() => signIn()} loading={pending} icon={<Wallet className="size-4" />}>
          Se connecter avec MetaMask
        </Button>
        {error && <p className="mt-1 max-w-64 text-right text-[12px] text-brick">{error}</p>}
      </div>
    );
  }
  const role = me.isAdmin ? "Admin" : me.isModerator ? "Modérateur" : me.isMerchant ? "Commerçant" : "Client";
  return (
    <div className="flex items-center gap-2">
      <Link to="/notifications" className="relative rounded-md p-2 text-muted hover:bg-sunken hover:text-ink" aria-label={`Notifications (${me.unreadNotifications} non lues)`}>
        <Bell className="size-[18px]" />
        {me.unreadNotifications > 0 && (
          <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-brick text-[10px] font-semibold text-white">{Math.min(me.unreadNotifications, 9)}</span>
        )}
      </Link>
      <div className="flex items-center gap-2 rounded-md border border-line bg-surface py-1 pl-2.5 pr-1">
        <span className="size-2 rounded-full bg-green" aria-hidden />
        <span className="font-mono text-[13px]">{shortAddress(me.address)}</span>
        <span className="rounded bg-sunken px-1.5 text-[11px] font-medium text-ink-2">{role}</span>
        <button onClick={() => signOut()} className="rounded p-1.5 text-faint hover:bg-sunken hover:text-ink" title="Se déconnecter" aria-label="Se déconnecter">
          <LogOut className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

/** Warnings that matter for every page: wrong network, MetaMask account ≠ session. */
function Banners() {
  const w = useWallet();
  const { data: me } = useMe();
  const { signIn, pending } = useSignIn();
  if (w.wrongNetwork) {
    return (
      <Notice
        tone="amber"
        title="MetaMask n'est pas sur le bon réseau"
        action={
          <Button size="sm" variant="secondary" onClick={() => w.switchNetwork()}>
            Passer sur Hardhat local
          </Button>
        }
      >
        TrustReview fonctionne sur le réseau local Hardhat (chain ID {w.config?.chainId}).
      </Notice>
    );
  }
  if (me && w.account && w.account !== me.address) {
    return (
      <Notice
        tone="amber"
        title="Le compte MetaMask a changé"
        action={
          <Button size="sm" variant="secondary" loading={pending} onClick={() => signIn()}>
            Se connecter avec {shortAddress(w.account)}
          </Button>
        }
      >
        Votre session est celle de {shortAddress(me.address)}, mais MetaMask signera avec {shortAddress(w.account)}. Le contrat ne connaît que l'adresse qui signe.
      </Notice>
    );
  }
  return null;
}

export function Layout() {
  const { isLoading } = useMe();
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "center" });
    else window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <Brand />
          <div className="order-3 w-full min-w-0 md:order-2 md:w-auto md:flex-1">
            <Nav />
          </div>
          <div className="order-2 ml-auto md:order-3">
            <Session />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 empty:hidden">
          <Banners />
        </div>
        {isLoading ? <Spinner /> : <Outlet />}
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-[13px] text-muted sm:px-6">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-4" /> © 2026 TrustReview · Chaque avis est lié à un achat vérifié et ne peut pas être supprimé.
          </span>
          <nav className="flex gap-4" aria-label="Liens du pied de page">
            <Link to="/" className="hover:text-ink">
              Comment ça marche
            </Link>
            <Link to="/verifier" className="link">
              Vérifier un avis sur la blockchain
            </Link>
          </nav>
        </div>
      </footer>
      <TxToaster />
    </div>
  );
}
