import { CircleAlert, CircleCheck, CircleX, Loader2 } from "lucide-react";
import type { TxPhase } from "@/lib/useChainTx";
import { Hash, cx } from "./ui";

/**
 * Shows exactly where a blockchain transaction is. "Envoyée" is never
 * presented as success: only a mined, successful receipt is "Confirmée".
 */
export function TxStatus({ state, onDismiss, className }: { state: TxPhase; onDismiss?: () => void; className?: string }) {
  if (state.phase === "idle") return null;

  const row = (icon: React.ReactNode, title: string, body?: React.ReactNode, tone = "border-line bg-sunken/50") => (
    <div className={cx("flex gap-3 rounded-md border px-3.5 py-3 text-[14px]", tone, className)} role="status" aria-live="polite">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-medium">{title}</p>
        {body}
      </div>
      {onDismiss && ["confirmed", "rejected", "reverted", "failed"].includes(state.phase) && (
        <button onClick={onDismiss} className="self-start text-[13px] text-muted hover:text-ink">
          Fermer
        </button>
      )}
    </div>
  );
  const spin = <Loader2 className="size-4 animate-spin text-muted" />;
  const hashLine = (h?: string) =>
    h ? (
      <div className="flex items-center gap-2 text-[13px] text-muted">
        Transaction <Hash value={h} label="le hash de transaction" />
      </div>
    ) : null;

  switch (state.phase) {
    case "signing":
      return row(spin, "En attente de votre signature dans MetaMask", <p className="text-muted">Vérifiez les détails dans la fenêtre du wallet.</p>);
    case "pending":
      return row(spin, "Envoyée, en attente d'être minée", hashLine(state.hash));
    case "recording":
      return row(spin, "Minée, synchronisation avec la plateforme", hashLine(state.hash));
    case "confirmed":
      return row(
        <CircleCheck className="size-4 text-green" />,
        "Confirmée sur la blockchain",
        <>
          {hashLine(state.hash)}
          {state.note && <p className="text-[13px] text-amber">{state.note}</p>}
        </>,
        "border-green/25 bg-green-soft/50",
      );
    case "rejected":
      return row(<CircleX className="size-4 text-muted" />, "Annulée", <p className="text-muted">{state.message}</p>);
    case "reverted":
      return row(
        <CircleAlert className="size-4 text-brick" />,
        `Refusée par le smart contract : ${state.name}`,
        <>
          <p className="text-ink-2">{state.message}</p>
          {hashLine(state.hash)}
          {!state.hash && <p className="text-[13px] text-muted">Détecté lors de la simulation : rien n'a été envoyé à la blockchain.</p>}
          {state.hash && <p className="text-[13px] text-muted">La transaction a été minée puis annulée par le contrat : aucun état n'a changé.</p>}
        </>,
        "border-brick/25 bg-brick-soft/50",
      );
    case "failed":
      return row(<CircleAlert className="size-4 text-brick" />, "La transaction a échoué", <p className="text-ink-2">{state.message}</p>, "border-brick/25 bg-brick-soft/50");
  }
}
