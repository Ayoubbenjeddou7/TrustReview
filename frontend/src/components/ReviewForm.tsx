import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useChainTx } from "@/lib/useChainTx";
import { personalDataWarnings } from "@/lib/pii";
import { shortAddress, utf8Bytes } from "@/lib/format";
import { useWallet } from "@/lib/wallet";
import { TxStatus } from "./TxStatus";
import { Button, Dialog, Field, Notice, StarInput, Textarea } from "./ui";

const MAX = 500;

/**
 * Writes (or edits) a review. The text goes on-chain: it is public and
 * permanent, so the form warns about personal data before signing.
 */
export function ReviewForm({
  mode,
  purchaseId,
  reviewId,
  shopName,
  productName,
  initial,
  onClose,
}: {
  mode: "write" | "edit";
  purchaseId?: number;
  reviewId?: number;
  shopName: string;
  productName: string;
  initial?: { rating: number; comment: string };
  /** `done` is true when the review was confirmed on-chain. */
  onClose: (done?: boolean) => void;
}) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [comment, setComment] = useState(initial?.comment ?? "");
  const tx = useChainTx();
  const wallet = useWallet();
  const bytes = utf8Bytes(comment);
  const warnings = personalDataWarnings(comment);
  const done = tx.state.phase === "confirmed";

  const submit = () =>
    tx.run({
      label: mode === "write" ? "Avis publié" : "Avis modifié",
      send: (c, o) => (mode === "write" ? c.writeReview(purchaseId, rating, comment.trim(), o) : c.editReview(reviewId, rating, comment.trim(), o)),
    });

  return (
    <Dialog
      open
      onClose={() => onClose(done)}
      title={mode === "write" ? `Votre avis sur ${shopName}` : "Modifier votre avis"}
      footer={
        done ? (
          <Button onClick={() => onClose(true)}>Terminé</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onClose(false)}>
              Annuler
            </Button>
            <Button onClick={submit} loading={tx.busy} disabled={rating === 0 || bytes > MAX}>
              {mode === "write" ? "Publier sur la blockchain" : "Enregistrer la modification"}
            </Button>
          </>
        )
      }
    >
      <p className="text-[14px] text-muted">
        Achat : {productName} · signé par le wallet <span className="font-mono text-ink-2">{wallet.account ? shortAddress(wallet.account) : "—"}</span>
      </p>
      <Field label="Note">
        <StarInput value={rating} onChange={setRating} />
      </Field>
      <Field label="Commentaire (facultatif)" htmlFor="comment" hint={<span className={bytes > MAX ? "text-brick" : undefined}>{bytes}/{MAX} octets (un « é » compte pour 2)</span>}>
        <Textarea id="comment" rows={5} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Décrivez votre expérience…" aria-invalid={bytes > MAX} />
      </Field>
      {warnings.length > 0 && (
        <Notice tone="amber" icon={<TriangleAlert className="size-4 text-amber" />} title="Votre texte semble contenir des données personnelles">
          Il contient {warnings.join(", ")}. Un avis est écrit sur la blockchain : il sera public et ne pourra jamais être effacé.
        </Notice>
      )}
      <Notice tone="neutral">
        {mode === "write"
          ? "Vous pourrez modifier cet avis une seule fois pendant 7 jours ; la version d'origine restera visible. Personne ne pourra le supprimer."
          : "C'est votre unique modification. La version d'origine restera lisible par tous."}
      </Notice>
      <TxStatus state={tx.state} />
    </Dialog>
  );
}
