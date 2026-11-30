import { useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, EyeOff, Flag, History, MessageSquareReply, ShieldCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { dateTime, eth, REASON_LABEL, shortAddress } from "@/lib/format";
import type { HideReason, Review, Target } from "@/lib/types";
import { Button, Dialog, Field, Notice, Pill, Select, Stars, Textarea, cx } from "./ui";

/**
 * One review as the public sees it. Badges tell the whole story: verified
 * purchase (and amount), refunded, edited (original available), hidden by
 * moderation (with the public reason). Hidden text is not shown by the site,
 * but the "Vérifier" link proves it still exists on-chain.
 */
export function ReviewCard({ review, actions }: { review: Review; actions?: React.ReactNode }) {
  const [showOriginal, setShowOriginal] = useState(false);
  const [report, setReport] = useState<Target | null>(null);
  const { data: me } = useMe();

  return (
    <article id={`avis-${review.id}`} className={cx("scroll-mt-28 rounded-lg border bg-surface p-5", review.hidden ? "border-dashed border-line-strong" : "border-line")}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          {review.hidden ? (
            <p className="flex items-center gap-2 font-medium text-ink-2">
              <EyeOff className="size-4" /> Avis masqué par la modération
            </p>
          ) : (
            <Stars value={review.rating} size={17} />
          )}
          <p className="text-[13px] text-muted">
            <span className="font-mono">{shortAddress(review.author)}</span> · {dateTime(review.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Pill tone="green" title="Avis lié à un paiement enregistré dans le smart contract">
            <BadgeCheck className="size-3.5" /> Achat vérifié · {eth(review.purchase.amountWei)} ETH
          </Pill>
          {review.purchase.refunded && <Pill tone="amber">Remboursé</Pill>}
          {review.version > 1 && <Pill tone="neutral">Modifié</Pill>}
        </div>
      </header>

      {review.hidden ? (
        <p className="mt-3 text-[14px] text-muted">
          Raison publique : <strong className="font-medium text-ink-2">{REASON_LABEL[review.hideReason ?? ""]}</strong>. Le texte n'est pas supprimé : il reste
          lisible dans le contrat, mais le site ne le diffuse plus et la note ne compte plus dans la moyenne.
        </p>
      ) : (
        <>
          <p className="mt-1 text-[13px] text-muted">{review.purchase.productName}</p>
          {review.comment ? <p className="mt-3 whitespace-pre-line text-[15px] leading-7">{review.comment}</p> : <p className="mt-3 text-[14px] italic text-faint">Note sans commentaire.</p>}
          {review.version > 1 && (
            <div className="mt-3">
              <button onClick={() => setShowOriginal((v) => !v)} className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
                <History className="size-3.5" /> {showOriginal ? "Masquer la version d'origine" : "Voir la version d'origine"}
              </button>
              {showOriginal && (
                <div className="mt-2 rounded-md border-l-2 border-line-strong bg-sunken/60 px-3 py-2 text-[14px] text-ink-2">
                  <Stars value={review.originalRating} size={13} />
                  <p className="mt-1 whitespace-pre-line">{review.originalComment || <em className="text-faint">Sans commentaire</em>}</p>
                  <p className="mt-1 text-[12px] text-muted">Modifié le {dateTime(review.editedAt)}</p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {review.hasReply && (
        <div className="mt-4 rounded-md bg-accent-soft/60 px-4 py-3">
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-accent-ink">
            <MessageSquareReply className="size-4" /> Réponse du commerçant · {dateTime(review.repliedAt)}
          </p>
          {review.replyHidden ? (
            <p className="mt-1 text-[14px] text-muted">Réponse masquée par la modération ({REASON_LABEL[review.replyHideReason ?? ""]}).</p>
          ) : (
            <p className="mt-1 whitespace-pre-line text-[14px]">{review.reply}</p>
          )}
        </div>
      )}

      <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        <Link to={`/verifier/${review.id}`} className="inline-flex items-center gap-1.5 text-accent hover:underline">
          <ShieldCheck className="size-3.5" /> Vérifier sur la blockchain
        </Link>
        {me && !review.hidden && (
          <button onClick={() => setReport("REVIEW")} className="inline-flex items-center gap-1.5 text-muted hover:text-ink">
            <Flag className="size-3.5" /> Signaler
          </button>
        )}
        {me && review.hasReply && !review.replyHidden && (
          <button onClick={() => setReport("REPLY")} className="inline-flex items-center gap-1.5 text-muted hover:text-ink">
            <Flag className="size-3.5" /> Signaler la réponse
          </button>
        )}
        <span className="ml-auto text-faint">Avis n° {review.id}</span>
        {actions}
      </footer>

      {report && <ReportDialog reviewId={review.id} target={report} onClose={() => setReport(null)} />}
    </article>
  );
}

function ReportDialog({ reviewId, target, onClose }: { reviewId: number; target: Target; onClose: () => void }) {
  const [reason, setReason] = useState<HideReason>("ABUSE");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setStatus("sending");
    setError(null);
    try {
      await api.post(`/reviews/${reviewId}/reports`, { target, reason, note });
      setStatus("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Envoi impossible");
      setStatus("idle");
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={target === "REVIEW" ? "Signaler cet avis" : "Signaler cette réponse"}
      footer={
        status === "done" ? (
          <Button onClick={onClose}>Fermer</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Annuler
            </Button>
            <Button onClick={submit} loading={status === "sending"}>
              Envoyer le signalement
            </Button>
          </>
        )
      }
    >
      {status === "done" ? (
        <Notice tone="green" title="Signalement envoyé">
          Les modérateurs vont l'examiner. Un contenu n'est masqué que si 2 modérateurs sur 3 votent en ce sens, et il n'est jamais supprimé.
        </Notice>
      ) : (
        <>
          <p className="text-[14px] text-muted">Le signalement est gratuit et ne passe pas par la blockchain. Seule la décision des modérateurs y est inscrite.</p>
          <Field label="Raison" htmlFor="reason">
            <Select id="reason" value={reason} onChange={(e) => setReason(e.target.value as HideReason)}>
              {Object.entries(REASON_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Précision (facultatif)" htmlFor="note" hint={`${note.length}/300`}>
            <Textarea id="note" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error && <Notice tone="brick">{error}</Notice>}
        </>
      )}
    </Dialog>
  );
}
