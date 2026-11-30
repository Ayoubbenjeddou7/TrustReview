import { useEffect, useState } from "react";
import { CircleCheck, X } from "lucide-react";
import { Hash } from "./ui";

/**
 * A confirmed transaction often changes the page (the button that sent it
 * disappears). This keeps the confirmation and its hash visible for a few
 * seconds, wherever the user is.
 */
type ToastEvent = { id: number; title: string; hash: string };
const listeners = new Set<(e: ToastEvent) => void>();
let seq = 0;

export function announceConfirmed(title: string, hash: string) {
  const e = { id: ++seq, title, hash };
  listeners.forEach((l) => l(e));
}

export function TxToaster() {
  const [items, setItems] = useState<ToastEvent[]>([]);
  useEffect(() => {
    const on = (e: ToastEvent) => {
      setItems((xs) => [...xs, e]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== e.id)), 9000);
    };
    listeners.add(on);
    return () => void listeners.delete(on);
  }, []);
  if (!items.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] space-y-2" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="flex gap-3 rounded-md border border-green/30 bg-surface px-4 py-3 text-[14px] shadow-[0_8px_24px_-12px_rgba(27,29,38,0.3)]">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-green" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t.title}</p>
            <p className="flex items-center gap-1.5 text-[13px] text-muted">
              Confirmée sur la blockchain <Hash value={t.hash} label="le hash de transaction" />
            </p>
          </div>
          <button onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))} className="self-start text-faint hover:text-ink" aria-label="Fermer">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
