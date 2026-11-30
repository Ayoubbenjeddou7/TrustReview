import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parseEther } from "ethers";
import QRCode from "qrcode";
import { Download, Plus, QrCode, Store } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { date, dateTime, eth, shortAddress } from "@/lib/format";
import { useChainTx } from "@/lib/useChainTx";
import type { MerchantDashboard, Product, Review, ShopDetail } from "@/lib/types";
import { ReviewCard } from "@/components/ReviewCard";
import { TxStatus } from "@/components/TxStatus";
import { Amount, Button, Dialog, Empty, ErrorNotice, Field, Input, Notice, PageHeader, Panel, Pill, Section, ShopLogo, ShopStatusPill, Spinner, Stars, Tabs, Textarea } from "@/components/ui";

export function Merchant() {
  const dash = useQuery({ queryKey: ["merchant"], queryFn: () => api.get<MerchantDashboard>("/me/merchant") });
  const [tab, setTab] = useState<"shops" | "sales" | "reviews">("shops");

  if (dash.isLoading) return <Spinner />;
  if (dash.error || !dash.data) return <ErrorNotice error={dash.error} />;
  const d = dash.data;

  return (
    <div>
      <PageHeader
        title="Espace commerçant"
        description="Votre commerce, vos produits, vos ventes et les avis de vos clients. Vous pouvez répondre et rembourser, jamais supprimer ni modifier un avis."
      />
      <Earnings />
      {d.shops.length === 0 ? (
        <ApplyShop first />
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: "shops", label: `Mes commerces (${d.shops.length})` },
              { value: "sales", label: `Ventes (${d.sales.length})` },
              { value: "reviews", label: `Avis sans réponse (${d.toAnswer.length})` },
            ]}
          />
          <div className="mt-6">
            {tab === "shops" && (
              <div className="space-y-8">
                {d.shops.map((s) => (
                  <ShopManager key={s.id} shop={s} />
                ))}
                <ApplyShop />
              </div>
            )}
            {tab === "sales" && <Sales sales={d.sales} shops={d.shops} />}
            {tab === "reviews" && <ToAnswer reviews={d.toAnswer} />}
          </div>
        </>
      )}
    </div>
  );
}

function Earnings() {
  const balance = useQuery({ queryKey: ["balance"], queryFn: () => api.get<{ pendingWei: string }>("/me/balance") });
  const tx = useChainTx();
  if (!balance.data) return null;
  return (
    <div className="mb-8 space-y-3">
      <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <p className="text-[13px] text-muted">Gains disponibles dans le contrat</p>
          <p className="text-[22px] font-semibold">
            <Amount wei={balance.data.pendingWei} />
          </p>
          <p className="text-[13px] text-muted">98 % de chaque vente ; 2 % de commission vont à la plateforme.</p>
        </div>
        <Button disabled={balance.data.pendingWei === "0"} loading={tx.busy} onClick={() => tx.run({ label: "Gains retirés", send: (c, o) => c.withdraw(o) })}>
          Retirer vers mon wallet
        </Button>
      </Panel>
      <TxStatus state={tx.state} onDismiss={tx.reset} />
    </div>
  );
}

function ApplyShop({ first }: { first?: boolean }) {
  const [open, setOpen] = useState(!!first);
  const [form, setForm] = useState({ name: "", category: "", city: "" });
  const tx = useChainTx();
  if (!open) {
    return (
      <Button variant="secondary" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>
        Demander un autre commerce
      </Button>
    );
  }
  const valid = form.name.trim() && form.category.trim() && form.city.trim();
  return (
    <Panel className="space-y-4 p-5">
      <div className="flex items-center gap-2">
        <Store className="size-5 text-accent" />
        <h2 className="font-semibold">Demander l'ouverture d'un commerce</h2>
      </div>
      <p className="text-[14px] text-muted">
        La demande est enregistrée dans le contrat puis validée par l'administrateur, pour éviter les faux commerces et les usurpations d'enseigne. Le nom, la
        catégorie et la ville sont publics.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Nom du commerce" htmlFor="shop-name">
          <Input id="shop-name" maxLength={64} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Catégorie" htmlFor="shop-cat">
          <Input id="shop-cat" maxLength={32} placeholder="Café, Librairie…" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
        </Field>
        <Field label="Ville" htmlFor="shop-city">
          <Input id="shop-city" maxLength={32} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </Field>
      </div>
      <TxStatus state={tx.state} onDismiss={tx.reset} />
      <div className="flex gap-2">
        <Button disabled={!valid} loading={tx.busy} onClick={() => tx.run({ label: "Demande envoyée", send: (c, o) => c.applyShop(form.name.trim(), form.category.trim(), form.city.trim(), o) })}>
          Envoyer la demande
        </Button>
        {!first && (
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Annuler
          </Button>
        )}
      </div>
    </Panel>
  );
}

function ShopManager({ shop }: { shop: ShopDetail }) {
  const [qr, setQr] = useState(false);
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4">
        <div className="flex items-center gap-3">
          <ShopLogo name={shop.name} url={shop.logoUrl} size={44} />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold">{shop.name}</p>
              <ShopStatusPill status={shop.status} />
            </div>
            <p className="text-[13px] text-muted">
              {shop.category} · {shop.city} · commerce n° {shop.id}
            </p>
          </div>
        </div>
        {(shop.status === "ACTIVE" || shop.status === "SUSPENDED") && (
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5 text-[14px]">
              <Stars value={shop.average} size={14} /> {shop.visibleCount} avis
            </span>
            <Button size="sm" variant="secondary" icon={<QrCode className="size-4" />} onClick={() => setQr(true)}>
              QR code
            </Button>
            <Link to={`/commerces/${shop.id}`} className="link text-[14px]">
              Page publique
            </Link>
          </div>
        )}
      </div>
      {shop.status === "PENDING" ? (
        <p className="px-5 py-4 text-[14px] text-muted">En attente de validation par l'administrateur. Vous pourrez ajouter vos produits ensuite.</p>
      ) : shop.status === "REJECTED" ? (
        <p className="px-5 py-4 text-[14px] text-muted">Demande refusée par l'administrateur.</p>
      ) : (
        <div className="grid gap-8 px-5 py-5 lg:grid-cols-2">
          <ProductsEditor shop={shop} />
          <ProfileEditor shop={shop} />
        </div>
      )}
      {qr && <QrDialog shop={shop} onClose={() => setQr(false)} />}
    </Panel>
  );
}

function ProductsEditor({ shop }: { shop: ShopDetail }) {
  const tx = useChainTx();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [priceError, setPriceError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | null>(null);

  const add = async () => {
    let wei: bigint;
    try {
      wei = parseEther(price.replace(",", "."));
      if (wei <= 0n) throw new Error();
    } catch {
      setPriceError("Prix invalide (exemple : 0,005)");
      return;
    }
    setPriceError(null);
    const ok = await tx.run({ label: "Produit ajouté", send: (c, o) => c.addProduct(shop.id, name.trim(), wei, o) });
    if (ok) {
      setName("");
      setPrice("");
    }
  };

  return (
    <Section title="Produits" description="Le prix est fixé dans le contrat : le client paie exactement ce montant.">
      {shop.products.length > 0 && (
        <div className="divide-y divide-line rounded-md border border-line">
          {shop.products.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[14px]">
              <span className={p.active ? "" : "text-muted line-through"}>{p.name}</span>
              <span className="flex items-center gap-3">
                <Amount wei={p.priceWei} />
                <Button size="sm" variant="ghost" onClick={() => setEditing(p)}>
                  Modifier
                </Button>
              </span>
            </div>
          ))}
        </div>
      )}
      {shop.status === "ACTIVE" ? (
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Nouveau produit" htmlFor={`pn-${shop.id}`} className="min-w-40 flex-1">
            <Input id={`pn-${shop.id}`} maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Prix (ETH)" htmlFor={`pp-${shop.id}`} className="w-32" error={priceError ?? undefined}>
            <Input id={`pp-${shop.id}`} inputMode="decimal" placeholder="0,005" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Button disabled={!name.trim() || !price} loading={tx.busy} onClick={add}>
            Ajouter
          </Button>
        </div>
      ) : (
        <p className="text-[13px] text-muted">Commerce suspendu : ajout de produits impossible.</p>
      )}
      <TxStatus state={tx.state} onDismiss={tx.reset} />
      {editing && <EditProduct product={editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function EditProduct({ product, onClose }: { product: Product; onClose: () => void }) {
  const tx = useChainTx();
  const [price, setPrice] = useState(eth(product.priceWei, 18));
  const [active, setActive] = useState(product.active);
  const save = () => {
    let wei: bigint;
    try {
      wei = parseEther(price.replace(",", "."));
    } catch {
      return;
    }
    tx.run({ label: "Produit mis à jour", send: (c, o) => c.updateProduct(product.id, wei, active, o) });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Modifier « ${product.name} »`}
      footer={
        tx.state.phase === "confirmed" ? (
          <Button onClick={onClose}>Terminé</Button>
        ) : (
          <Button onClick={save} loading={tx.busy}>
            Enregistrer
          </Button>
        )
      }
    >
      <Field label="Prix (ETH)" htmlFor="ep">
        <Input id="ep" value={price} onChange={(e) => setPrice(e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> En vente
      </label>
      <p className="text-[13px] text-muted">Un changement de prix ne touche pas les achats passés. Un client qui enverrait l'ancien prix serait refusé par le contrat.</p>
      <TxStatus state={tx.state} />
    </Dialog>
  );
}

function ProfileEditor({ shop }: { shop: ShopDetail }) {
  const qc = useQueryClient();
  const [description, setDescription] = useState(shop.description);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    try {
      await api.patch(`/shops/${shop.id}/profile`, { description });
      setStatus("Description enregistrée");
      await qc.invalidateQueries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur");
    }
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      await api.upload(`/shops/${shop.id}/logo`, "logo", file);
      setStatus("Logo mis à jour");
      await qc.invalidateQueries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erreur");
    }
  };

  return (
    <Section title="Présentation" description="Hors blockchain : description et logo sont modifiables à tout moment, ils ne touchent pas aux avis.">
      <Field label="Description" htmlFor={`desc-${shop.id}`} hint={`${description.length}/1000`}>
        <Textarea id={`desc-${shop.id}`} rows={4} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={save}>
          Enregistrer la description
        </Button>
        <label className="inline-flex h-9 cursor-pointer items-center rounded-md border border-line-strong bg-surface px-4 text-sm font-medium hover:bg-sunken/60">
          Changer le logo
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
      </div>
      <p className="text-[13px] text-muted">Logo : PNG, JPEG ou WebP, 2 Mo maximum (le type réel est vérifié par le serveur).</p>
      {status && !error && <p className="text-[13px] text-green">{status}</p>}
      {error && <Notice tone="brick">{error}</Notice>}
    </Section>
  );
}

function QrDialog({ shop, onClose }: { shop: ShopDetail; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const link = `${window.location.origin}/commerces/${shop.id}`;
  useEffect(() => {
    QRCode.toDataURL(link, { width: 480, margin: 2, color: { dark: "#1b1d26", light: "#ffffff" } }).then(setUrl);
  }, [link]);
  return (
    <Dialog
      open
      onClose={onClose}
      title="QR code à afficher en boutique"
      footer={
        url && (
          <a href={url} download={`trustreview-commerce-${shop.id}.png`}>
            <Button icon={<Download className="size-4" />}>Télécharger</Button>
          </a>
        )
      }
    >
      <div className="flex flex-col items-center gap-3 text-center">
        {url ? <img src={url} alt={`QR code vers ${link}`} className="size-60" /> : <Spinner />}
        <p className="font-semibold">{shop.name}</p>
        <p className="text-[14px] text-muted">Vos clients scannent, paient via le contrat et peuvent ensuite donner un avis vérifié.</p>
        <p className="break-all font-mono text-[12px] text-faint">{link}</p>
      </div>
    </Dialog>
  );
}

function Sales({ sales, shops }: { sales: MerchantDashboard["sales"]; shops: ShopDetail[] }) {
  const balance = useQuery({ queryKey: ["balance"], queryFn: () => api.get<{ pendingWei: string }>("/me/balance") });
  const tx = useChainTx();
  const [busy, setBusy] = useState<number | null>(null);
  if (sales.length === 0) return <Empty title="Aucune vente pour l'instant" />;
  const shopName = (id: number) => shops.find((s) => s.id === id)?.name ?? `#${id}`;

  const refund = async (s: MerchantDashboard["sales"][number]) => {
    const amount = BigInt(s.amountWei);
    const pending = BigInt(balance.data?.pendingWei ?? "0");
    // The contract takes what it can from the merchant balance; msg.value covers the rest.
    const value = pending >= amount ? 0n : amount - pending;
    setBusy(s.id);
    await tx.run({ label: `Achat n° ${s.id} remboursé`, send: (c, o) => c.refund(s.id, { ...o, value }) });
    setBusy(null);
  };

  return (
    <div className="space-y-4">
      <p className="text-[14px] text-muted">
        Un remboursement rend au client la totalité du montant payé (la commission reste à la plateforme). Il ne retire jamais au client le droit de laisser un
        avis : l'avis affichera simplement « Remboursé ».
      </p>
      <TxStatus state={tx.state} onDismiss={tx.reset} />
      <Panel className="overflow-x-auto">
        <table className="w-full min-w-[42rem] text-[14px]">
          <thead className="border-b border-line text-left text-[13px] text-muted">
            <tr>
              <th className="px-4 py-2.5 font-medium">Achat</th>
              <th className="px-4 py-2.5 font-medium">Produit</th>
              <th className="px-4 py-2.5 font-medium">Client</th>
              <th className="px-4 py-2.5 font-medium">Montant</th>
              <th className="px-4 py-2.5 font-medium">Avis</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sales.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2.5">
                  n° {s.id}
                  <div className="text-[12px] text-muted">{dateTime(s.paidAt)}</div>
                </td>
                <td className="px-4 py-2.5">
                  {s.product}
                  <div className="text-[12px] text-muted">{shopName(s.shopId)}</div>
                </td>
                <td className="px-4 py-2.5 font-mono text-[13px]">{shortAddress(s.buyer)}</td>
                <td className="px-4 py-2.5">
                  <Amount wei={s.amountWei} />
                </td>
                <td className="px-4 py-2.5">{s.review ? s.review.hidden ? <Pill tone="brick">Masqué</Pill> : <Stars value={s.review.rating} size={13} /> : <span className="text-faint">—</span>}</td>
                <td className="px-4 py-2.5 text-right">
                  {s.refunded ? (
                    <Pill tone="amber">Remboursé</Pill>
                  ) : s.refundableUntil ? (
                    <Button size="sm" variant="secondary" loading={busy === s.id} disabled={tx.busy} onClick={() => refund(s)} title={`Jusqu'au ${date(s.refundableUntil)}`}>
                      Rembourser
                    </Button>
                  ) : (
                    <span className="text-[12px] text-faint">Délai dépassé</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

function ToAnswer({ reviews }: { reviews: Review[] }) {
  if (reviews.length === 0) return <Empty title="Vous avez répondu à tous les avis" />;
  return (
    <div className="space-y-4">
      <p className="text-[14px] text-muted">Une seule réponse par avis, publique et définitive : relisez-vous avant de signer.</p>
      {reviews.map((r) => (
        <div key={r.id} className="space-y-2">
          <ReviewCard review={r} />
          <ReplyBox reviewId={r.id} />
        </div>
      ))}
    </div>
  );
}

function ReplyBox({ reviewId }: { reviewId: number }) {
  const [text, setText] = useState("");
  const tx = useChainTx();
  const bytes = new TextEncoder().encode(text).length;
  return (
    <div className="ml-6 space-y-2 border-l-2 border-accent/30 pl-4">
      <Textarea rows={2} placeholder="Votre réponse publique…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Réponse" />
      <div className="flex items-center gap-3">
        <Button size="sm" disabled={!text.trim() || bytes > 500} loading={tx.busy} onClick={() => tx.run({ label: "Réponse publiée", send: (c, o) => c.replyToReview(reviewId, text.trim(), o) })}>
          Répondre
        </Button>
        <span className={bytes > 500 ? "text-[12px] text-brick" : "text-[12px] text-muted"}>{bytes}/500 octets</span>
      </div>
      <TxStatus state={tx.state} onDismiss={tx.reset} />
    </div>
  );
}
