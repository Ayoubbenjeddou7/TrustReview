import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ShoppingBag } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { eth, monthLabel, rating, shortAddress } from "@/lib/format";
import { eventArg, useChainTx } from "@/lib/useChainTx";
import type { Page, Product, Review, ShopDetail, ShopStats } from "@/lib/types";
import { ReviewCard } from "@/components/ReviewCard";
import { ReviewForm } from "@/components/ReviewForm";
import { TxStatus } from "@/components/TxStatus";
import { Amount, Button, Empty, ErrorNotice, Notice, Panel, Section, Select, ShopLogo, ShopStatusPill, Spinner, Stars } from "@/components/ui";

export function ShopPage() {
  const shopId = Number(useParams().id);
  const { data: me } = useMe();
  const [sort, setSort] = useState("recent");
  const shop = useQuery({ queryKey: ["shop", shopId], queryFn: () => api.get<ShopDetail>(`/shops/${shopId}`) });
  const isPublic = shop.data?.status === "ACTIVE" || shop.data?.status === "SUSPENDED";
  const stats = useQuery({ queryKey: ["shop-stats", shopId], queryFn: () => api.get<ShopStats>(`/shops/${shopId}/stats`), enabled: isPublic });
  const reviews = useQuery({
    queryKey: ["shop-reviews", shopId, sort],
    queryFn: () => api.get<Page<Review>>(`/shops/${shopId}/reviews?sort=${sort}&pageSize=50`),
    enabled: isPublic,
  });

  if (shop.isLoading) return <Spinner />;
  if (shop.error || !shop.data) return <ErrorNotice error={shop.error ?? new Error("Commerce introuvable")} />;
  const s = shop.data;
  const isOwner = me?.address === s.owner;

  return (
    <div className="space-y-10">
      <header className="flex flex-col gap-6 border-b border-line pb-8 md:flex-row md:items-end md:justify-between">
        <div className="flex items-start gap-4">
          <ShopLogo name={s.name} url={s.logoUrl} size={64} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[28px] font-semibold leading-tight">{s.name}</h1>
              {s.status !== "ACTIVE" && <ShopStatusPill status={s.status} />}
            </div>
            <p className="text-muted">
              {s.category} · {s.city} · commerçant <span className="font-mono text-[13px]">{shortAddress(s.owner)}</span>
            </p>
            {s.description && <p className="mt-2 max-w-2xl text-[15px] text-ink-2">{s.description}</p>}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <span className="font-serif text-[44px] font-semibold leading-none">{rating(s.average)}</span>
          <div>
            <Stars value={s.average} size={20} />
            <p className="text-[13px] text-muted">
              {s.visibleCount} avis comptés{s.hiddenCount > 0 && ` · ${s.hiddenCount} masqué${s.hiddenCount > 1 ? "s" : ""}`}
            </p>
            <p className="text-[12px] text-faint">Moyenne calculée par le smart contract</p>
          </div>
        </div>
      </header>

      {s.status === "SUSPENDED" && (
        <Notice tone="brick" title="Commerce suspendu par l'administrateur">
          Il n'accepte plus de nouveaux achats, mais ses clients peuvent toujours laisser leur avis : une suspension ne bloque jamais les critiques.
        </Notice>
      )}
      {isOwner && (
        <Notice tone="accent" title="C'est votre commerce" action={<Link to="/commercant" className="link text-[14px]">Espace commerçant</Link>}>
          Le contrat vous interdit d'acheter ici, et donc de vous noter vous-même.
        </Notice>
      )}

      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-10">
          <Products shop={s} isOwner={isOwner} signedIn={!!me} />

          <Section
            title="Avis"
            description="Du plus récent au plus ancien par défaut. Chaque avis est lié à un paiement enregistré dans le contrat."
            actions={
              <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-auto" aria-label="Trier les avis">
                <option value="recent">Plus récents</option>
                <option value="best">Meilleures notes</option>
                <option value="worst">Moins bonnes notes</option>
              </Select>
            }
          >
            {reviews.isLoading ? (
              <Spinner />
            ) : !reviews.data?.items.length ? (
              <Empty title="Pas encore d'avis">Le premier avis viendra d'un client qui a acheté ici.</Empty>
            ) : (
              <div className="space-y-4">
                {reviews.data.items.map((r) => (
                  <ReviewCard key={r.id} review={r} />
                ))}
              </div>
            )}
          </Section>
        </div>

        <aside className="space-y-6">{stats.data && <StatsPanel stats={stats.data} />}</aside>
      </div>
    </div>
  );
}

function Products({ shop, isOwner, signedIn }: { shop: ShopDetail; isOwner: boolean; signedIn: boolean }) {
  const tx = useChainTx();
  const [bought, setBought] = useState<{ purchaseId: number; product: Product } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [buying, setBuying] = useState<number | null>(null);
  const canBuy = shop.status === "ACTIVE" && !isOwner;

  const buy = async (p: Product) => {
    setBuying(p.id);
    setBought(null);
    const receipt = await tx.run({ label: `Achat : ${p.name}`, send: (c, o) => c.buy(p.id, { ...o, value: BigInt(p.priceWei) }) });
    const purchaseId = eventArg(receipt, "Purchased", "purchaseId");
    if (purchaseId) setBought({ purchaseId, product: p });
    setBuying(null);
  };

  return (
    <Section title="Produits" description="Le paiement passe par le smart contract : il prouve l'achat et ouvre le droit à un avis pendant 90 jours.">
      {shop.products.length === 0 ? (
        <Empty title="Aucun produit en vente" />
      ) : (
        <Panel className="divide-y divide-line">
          {shop.products.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
              <div>
                <p className="font-medium">{p.name}</p>
                {!p.active && <p className="text-[13px] text-muted">Retiré de la vente</p>}
              </div>
              <div className="flex items-center gap-4">
                <Amount wei={p.priceWei} />
                {canBuy && p.active && (
                  <Button size="sm" icon={<ShoppingBag className="size-4" />} loading={tx.busy && buying === p.id} disabled={tx.busy || !signedIn} onClick={() => buy(p)}>
                    Acheter
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Panel>
      )}
      {!signedIn && canBuy && <p className="text-[13px] text-muted">Connectez-vous avec MetaMask pour acheter.</p>}
      <TxStatus state={tx.state} onDismiss={tx.reset} />
      {bought && (
        <Notice
          tone="green"
          title={`Achat n° ${bought.purchaseId} enregistré : ${eth(bought.product.priceWei)} ETH`}
          action={
            <Button size="sm" onClick={() => setReviewing(true)}>
              Laisser un avis
            </Button>
          }
        >
          Vous pouvez donner votre avis maintenant ou plus tard depuis « Mes achats ».
        </Notice>
      )}
      {reviewing && bought && (
        <ReviewForm
          mode="write"
          purchaseId={bought.purchaseId}
          shopName={shop.name}
          productName={bought.product.name}
          onClose={(done) => {
            setReviewing(false);
            if (done) {
              setBought(null);
              tx.reset();
            }
          }}
        />
      )}
    </Section>
  );
}

function StatsPanel({ stats }: { stats: ShopStats }) {
  const max = Math.max(1, ...stats.distribution.map((d) => d.count));
  const maxMonth = Math.max(1, ...stats.months.map((m) => m.count));
  return (
    <Panel className="space-y-6 p-5">
      <div>
        <h2 className="text-[15px] font-semibold">Répartition des notes</h2>
        <div className="mt-3 space-y-1.5">
          {[...stats.distribution].reverse().map((d) => (
            <div key={d.stars} className="flex items-center gap-2 text-[13px]">
              <span className="w-8 text-muted">{d.stars} ★</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
                <div className="h-full rounded-full bg-star" style={{ width: `${(d.count / max) * 100}%` }} />
              </div>
              <span className="w-5 text-right tabular text-muted">{d.count}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h2 className="text-[15px] font-semibold">Avis sur 6 mois</h2>
        <div className="mt-3 flex items-end gap-2" aria-label="Nombre d'avis par mois">
          {stats.months.map((m) => (
            <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.count} avis${m.average ? `, moyenne ${m.average}` : ""}`}>
              <span className="text-[11px] tabular text-muted">{m.count || ""}</span>
              <div className="flex h-20 w-full items-end">
                <div className="w-full rounded-t bg-accent/80" style={{ height: `${(m.count / maxMonth) * 100}%`, minHeight: m.count ? 4 : 0 }} />
              </div>
              <span className="text-[11px] text-muted">{monthLabel(m.month)}</span>
            </div>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 border-t border-line pt-4 text-[13px]">
        <Stat label="Achats" value={stats.purchases} />
        <Stat label="Taux d'avis" value={stats.reviewRate === null ? "—" : `${stats.reviewRate} %`} />
        <Stat label="Réponses du commerçant" value={stats.responseRate === null ? "—" : `${stats.responseRate} %`} />
        <Stat label="Remboursements" value={stats.refunds} />
        <Stat label="Avis modifiés" value={stats.editedReviews} />
        <Stat label="Avis masqués" value={stats.hiddenReviews} />
      </dl>
    </Panel>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="text-[17px] font-semibold tabular">{value}</dd>
    </div>
  );
}
