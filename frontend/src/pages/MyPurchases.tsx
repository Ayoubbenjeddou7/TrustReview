import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { date, dateTime } from "@/lib/format";
import { useChainTx } from "@/lib/useChainTx";
import type { MyPurchase } from "@/lib/types";
import { ReviewForm } from "@/components/ReviewForm";
import { TxStatus } from "@/components/TxStatus";
import { Amount, Button, Empty, ErrorNotice, Notice, PageHeader, Panel, Pill, Spinner, Stars } from "@/components/ui";

export function MyPurchases() {
  const purchases = useQuery({ queryKey: ["my-purchases"], queryFn: () => api.get<MyPurchase[]>("/me/purchases") });
  const [form, setForm] = useState<{ mode: "write" | "edit"; p: MyPurchase } | null>(null);

  return (
    <div>
      <PageHeader title="Mes achats" description="Chaque achat payé via le contrat vous donne le droit de laisser un avis, pendant 90 jours, un seul par achat." />
      <Refunds />
      <ErrorNotice error={purchases.error} />
      {purchases.isLoading ? (
        <Spinner />
      ) : !purchases.data?.length ? (
        <Empty title="Aucun achat pour l'instant" action={<Link to="/commerces" className="link">Parcourir les commerces</Link>}>
          Achetez un produit dans un commerce pour pouvoir le noter.
        </Empty>
      ) : (
        <Panel className="divide-y divide-line">
          {purchases.data.map((p) => (
            <div key={p.id} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <p className="font-medium">
                  <Link to={`/commerces/${p.shop.id}`} className="hover:underline">
                    {p.shop.name}
                  </Link>{" "}
                  <span className="font-normal text-muted">· {p.product.name}</span>
                </p>
                <p className="text-[13px] text-muted">
                  Achat n° {p.id} · {dateTime(p.paidAt)} · <Amount wei={p.amountWei} />
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {p.refunded && <Pill tone="amber">Remboursé le {date(p.refundedAt)}</Pill>}
                  {p.review?.hidden && <Pill tone="brick">Avis masqué par la modération</Pill>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 md:justify-end">
                {p.review ? (
                  <>
                    <Link to={`/commerces/${p.shop.id}#avis-${p.review.id}`} className="flex items-center gap-2 text-[13px] text-muted hover:text-ink">
                      <Stars value={p.review.rating} size={14} /> {p.review.version > 1 ? "Avis modifié" : "Votre avis"}
                    </Link>
                    {p.editableUntil && (
                      <Button size="sm" variant="secondary" onClick={() => setForm({ mode: "edit", p })}>
                        Modifier (jusqu'au {date(p.editableUntil)})
                      </Button>
                    )}
                  </>
                ) : p.canReview ? (
                  <Button size="sm" onClick={() => setForm({ mode: "write", p })}>
                    Laisser un avis
                  </Button>
                ) : p.cooldownUntil ? (
                  <span className="max-w-64 text-[13px] text-muted">Vous avez déjà noté ce commerce récemment : nouvel avis possible le {date(p.cooldownUntil)}.</span>
                ) : (
                  <span className="text-[13px] text-muted">Délai d'avis dépassé ({date(p.reviewDeadline)}).</span>
                )}
              </div>
            </div>
          ))}
        </Panel>
      )}

      {form && (
        <ReviewForm
          mode={form.mode}
          purchaseId={form.p.id}
          reviewId={form.p.review?.id}
          shopName={form.p.shop.name}
          productName={form.p.product.name}
          initial={form.p.review ? { rating: form.p.review.rating, comment: form.p.review.comment } : undefined}
          onClose={() => setForm(null)}
          key={`${form.mode}-${form.p.id}`}
        />
      )}
    </div>
  );
}

/** Refunds are credited in the contract; the customer withdraws them (pull payment). */
function Refunds() {
  const balance = useQuery({ queryKey: ["balance"], queryFn: () => api.get<{ pendingWei: string }>("/me/balance") });
  const tx = useChainTx();
  if (!balance.data || balance.data.pendingWei === "0") return tx.state.phase === "idle" ? null : <TxStatus state={tx.state} onDismiss={tx.reset} className="mb-6" />;
  return (
    <div className="mb-6 space-y-3">
      <Notice
        tone="green"
        title={
          <>
            Vous avez <Amount wei={balance.data.pendingWei} /> à retirer
          </>
        }
        action={
          <Button size="sm" loading={tx.busy} onClick={() => tx.run({ label: "Retrait effectué", send: (c, o) => c.withdraw(o) })}>
            Retirer vers mon wallet
          </Button>
        }
      >
        Un commerçant vous a remboursé. Le contrat ne vous envoie jamais d'ETH automatiquement : c'est vous qui le retirez.
      </Notice>
      <TxStatus state={tx.state} onDismiss={tx.reset} />
    </div>
  );
}
