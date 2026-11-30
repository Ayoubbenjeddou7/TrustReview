import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Contract, ContractTransactionResponse, Overrides } from "ethers";
import { Ban, SearchX } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { contractInterface } from "@/lib/contract";
import { useChainTx } from "@/lib/useChainTx";
import type { MerchantDashboard, MyPurchase, Page, Shop, ShopDetail } from "@/lib/types";
import { TxStatus } from "@/components/TxStatus";
import { Button, Input, Notice, PageHeader, Panel, Section } from "@/components/ui";

interface Ctx {
  myPurchases: MyPurchase[];
  merchant: MerchantDashboard | undefined;
  anyShop: ShopDetail | undefined;
}

interface Scenario {
  title: string;
  rule: string;
  expected: string;
  /** null when the scenario needs something the current wallet does not have */
  build: (ctx: Ctx, input: number) => ((c: Contract, o: Overrides) => Promise<ContractTransactionResponse>) | null;
  needs?: string;
  input?: { label: string; default: number };
}

const SCENARIOS: Scenario[] = [
  {
    title: "Écrire un avis sans avoir acheté",
    rule: "Seul l'acheteur d'un achat peut le noter.",
    expected: "NotBuyer",
    input: { label: "Achat d'un autre client (n°)", default: 1 },
    build: (_ctx, id) => (c, o) => c.writeReview(id, 5, "Faux avis : je n'ai jamais rien acheté ici", o),
  },
  {
    title: "Laisser un deuxième avis sur le même achat",
    rule: "Un seul avis par achat.",
    expected: "AlreadyReviewed",
    needs: "un achat que vous avez déjà noté",
    build: (ctx) => {
      const p = ctx.myPurchases.find((x) => x.review);
      return p ? (c, o) => c.writeReview(p.id, 5, "Encore un avis", o) : null;
    },
  },
  {
    title: "Donner 6 étoiles",
    rule: "La note doit être comprise entre 1 et 5 (vérifié par le contrat, pas seulement par le formulaire).",
    expected: "InvalidRating",
    needs: "un achat pas encore noté",
    build: (ctx) => {
      const p = ctx.myPurchases.find((x) => !x.review);
      return p ? (c, o) => c.writeReview(p.id, 6, "Six étoiles !", o) : null;
    },
  },
  {
    title: "Acheter dans son propre commerce pour s'auto-noter",
    rule: "Un commerçant ne peut pas acheter chez lui, donc jamais se noter.",
    expected: "SelfPurchase",
    needs: "être commerçant avec un produit en vente",
    build: (ctx) => {
      const p = ctx.merchant?.shops.flatMap((s) => (s.status === "ACTIVE" ? s.products.filter((x) => x.active) : []))[0];
      return p ? (c, o) => c.buy(p.id, { ...o, value: BigInt(p.priceWei) }) : null;
    },
  },
  {
    title: "Payer un montant différent du prix",
    rule: "Le montant envoyé doit être exactement le prix inscrit dans le contrat.",
    expected: "WrongAmount",
    build: (ctx) => {
      const p = ctx.anyShop?.products.find((x) => x.active);
      return p ? (c, o) => c.buy(p.id, { ...o, value: BigInt(p.priceWei) - 1n }) : null;
    },
  },
  {
    title: "Modifier l'avis de quelqu'un d'autre",
    rule: "Seul l'auteur peut modifier son avis, une fois, sous 7 jours.",
    expected: "NotAuthor",
    input: { label: "Avis d'un autre client (n°)", default: 1 },
    build: (_ctx, id) => (c, o) => c.editReview(id, 1, "Avis réécrit par un tiers", o),
  },
  {
    title: "Masquer un avis sans être modérateur",
    rule: "Seuls les 3 modérateurs fixés au déploiement votent, et il en faut 2.",
    expected: "NotModerator",
    input: { label: "Avis à masquer (n°)", default: 1 },
    build: (_ctx, id) => (c, o) => c.voteHide(id, 0, 1, o),
  },
  {
    title: "Valider un commerce sans être administrateur",
    rule: "Seul l'administrateur valide les demandes de commerce.",
    expected: "OwnableUnauthorizedAccount",
    input: { label: "Commerce (n°)", default: 3 },
    build: (_ctx, id) => (c, o) => c.approveShop(id, o),
  },
];

export function Demo() {
  const { data: me } = useMe();
  const myPurchases = useQuery({ queryKey: ["my-purchases"], queryFn: () => api.get<MyPurchase[]>("/me/purchases"), enabled: !!me });
  const merchant = useQuery({ queryKey: ["merchant"], queryFn: () => api.get<MerchantDashboard>("/me/merchant"), enabled: !!me });
  const firstShop = useQuery({ queryKey: ["shops", "first"], queryFn: () => api.get<Page<Shop>>("/shops?sort=recent&pageSize=1") });
  const anyShopId = firstShop.data?.items[0]?.id;
  const anyShop = useQuery({ queryKey: ["shop", anyShopId], queryFn: () => api.get<ShopDetail>(`/shops/${anyShopId}`), enabled: !!anyShopId });
  const ctx: Ctx = { myPurchases: myPurchases.data ?? [], merchant: merchant.data, anyShop: anyShop.data };

  return (
    <div>
      <PageHeader
        title="Scénarios refusés"
        description="Chaque bouton envoie une vraie transaction interdite. MetaMask ne la bloque pas : elle est minée, puis le smart contract la refuse avec une erreur nommée, et aucun état ne change."
      />
      {!me && <Notice tone="amber" title="Connectez-vous avec MetaMask pour lancer les tentatives." />}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {SCENARIOS.map((s) => (
          <ScenarioCard key={s.title} scenario={s} ctx={ctx} signedIn={!!me} />
        ))}
      </div>
      <NoDelete />
    </div>
  );
}

function ScenarioCard({ scenario, ctx, signedIn }: { scenario: Scenario; ctx: Ctx; signedIn: boolean }) {
  const tx = useChainTx();
  const [value, setValue] = useState(String(scenario.input?.default ?? ""));
  const send = scenario.build(ctx, Number(value));
  return (
    <Panel className="flex flex-col gap-3 p-5">
      <div className="flex items-start gap-3">
        <Ban className="mt-0.5 size-5 shrink-0 text-brick" />
        <div>
          <h2 className="font-semibold">{scenario.title}</h2>
          <p className="text-[14px] text-muted">{scenario.rule}</p>
          <p className="mt-1 text-[13px]">
            Erreur attendue : <code className="font-mono text-brick">{scenario.expected}</code>
          </p>
        </div>
      </div>
      {scenario.input && (
        <label className="flex items-center gap-2 text-[13px] text-muted">
          {scenario.input.label}
          <Input className="w-20" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} />
        </label>
      )}
      <div className="mt-auto">
        {send ? (
          <Button variant="danger" disabled={!signedIn} loading={tx.busy} onClick={() => tx.run({ label: scenario.title, send, force: true })}>
            Tenter (transaction réelle)
          </Button>
        ) : (
          <p className="text-[13px] text-faint">Nécessite {scenario.needs} avec le wallet connecté.</p>
        )}
      </div>
      <TxStatus state={tx.state} onDismiss={tx.reset} />
    </Panel>
  );
}

/** The strongest guarantee is an absence: there is no function to delete a review. */
function NoDelete() {
  const functions = contractInterface.fragments
    .filter((f) => f.type === "function")
    .map((f) => (f as unknown as { name: string; stateMutability: string }))
    .filter((f) => f.stateMutability !== "view" && f.stateMutability !== "pure")
    .map((f) => f.name)
    .sort();
  return (
    <Section title="Et supprimer un avis ?" className="mt-10">
      <Panel className="space-y-3 p-5">
        <p className="flex items-center gap-2 font-medium">
          <SearchX className="size-5 text-accent" /> Impossible : aucune fonction du contrat ne le permet.
        </p>
        <p className="text-[14px] text-muted">
          Voici toutes les fonctions qui modifient l'état du contrat, lues dans son ABI. Aucune ne supprime ni ne réécrit l'avis d'un autre. Le contrat n'a pas
          non plus de proxy : ce code ne peut pas être remplacé.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {functions.map((name) => (
            <code key={name} className="rounded bg-sunken px-2 py-0.5 font-mono text-[12px] text-ink-2">
              {name}()
            </code>
          ))}
        </div>
      </Panel>
    </Section>
  );
}
