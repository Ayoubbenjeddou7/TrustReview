import { forwardRef, useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Check, Copy, Loader2, Star, X } from "lucide-react";
import { eth, shortHash } from "@/lib/format";

export const cx = (...c: (string | false | null | undefined | 0)[]) => c.filter(Boolean).join(" ");

/* ─────────────────────────── Button ─────────────────────────── */
type Variant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
const variants: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover border border-accent-hover/40",
  secondary: "bg-surface text-ink border border-line-strong hover:border-ink-2/50 hover:bg-sunken/60",
  ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
  danger: "bg-surface text-brick border border-brick/40 hover:bg-brick-soft",
  quiet: "text-accent hover:text-accent-hover underline-offset-2 hover:underline px-0!",
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; loading?: boolean; icon?: ReactNode }>(
  function Button({ variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest }, ref) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cx(
          "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-4 text-sm",
          variants[variant],
          className,
        )}
        {...rest}
      >
        {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
        {children}
      </button>
    );
  },
);

/* ─────────────────────────── Form controls ─────────────────────────── */
const control =
  "rounded-md border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-faint transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:bg-sunken aria-[invalid=true]:border-brick";
/** Full width unless the caller sets its own width class. */
const width = (className?: string) => (className && /(^|\s)w-/.test(className) ? undefined : "w-full");

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cx(control, width(className), "h-9", className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cx(control, width(className), "py-2 leading-6", className)} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...p }, ref) {
  return <select ref={ref} className={cx(control, width(className), "h-9 pr-8", className)} {...p} />;
});

export function Field({ label, hint, error, children, htmlFor, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={cx("space-y-1.5", className)}>
      <label htmlFor={htmlFor} className="block text-[13px] font-medium text-ink-2">
        {label}
      </label>
      {children}
      {error ? <p className="text-[13px] text-brick">{error}</p> : hint ? <div className="text-[13px] text-muted">{hint}</div> : null}
    </div>
  );
}

/* ─────────────────────────── Stars ─────────────────────────── */
export function Stars({ value, size = 16, className }: { value: number | null; size?: number; className?: string }) {
  const v = value ?? 0;
  return (
    <span className={cx("inline-flex items-center gap-0.5", className)} role="img" aria-label={value === null ? "Pas de note" : `${v} sur 5`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, v - (i - 1)));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star className="absolute inset-0 text-star-empty" style={{ width: size, height: size }} fill="currentColor" strokeWidth={0} />
            {fill > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star className="text-star" style={{ width: size, height: size }} fill="currentColor" strokeWidth={0} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  const labels = ["", "Très mauvais", "Mauvais", "Correct", "Bien", "Excellent"];
  const shown = hover || value;
  return (
    <div className="flex items-center gap-3">
      <div className="flex" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Note">
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={value === i}
            aria-label={`${i} étoile${i > 1 ? "s" : ""}`}
            onMouseEnter={() => setHover(i)}
            onClick={() => onChange(i)}
            className="p-0.5"
          >
            <Star className={cx("size-7 transition-colors", i <= shown ? "text-star" : "text-star-empty")} fill="currentColor" strokeWidth={0} />
          </button>
        ))}
      </div>
      <span className="text-[14px] text-muted">{labels[shown]}</span>
    </div>
  );
}

/* ─────────────────────────── Pills ─────────────────────────── */
type Tone = "neutral" | "accent" | "amber" | "brick" | "green";
const tones: Record<Tone, string> = {
  neutral: "bg-sunken text-ink-2",
  accent: "bg-accent-soft text-accent-ink",
  amber: "bg-amber-soft text-amber",
  brick: "bg-brick-soft text-brick",
  green: "bg-green-soft text-green",
};
export function Pill({ tone = "neutral", children, dot = false, title }: { tone?: Tone; children: ReactNode; dot?: boolean; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-medium leading-5", tones[tone])}>
      {dot && <span className="size-1.5 rounded-full bg-current opacity-80" aria-hidden />}
      {children}
    </span>
  );
}

const SHOP_STATUS: Record<string, [string, Tone]> = {
  PENDING: ["En attente de validation", "amber"],
  ACTIVE: ["Actif", "green"],
  SUSPENDED: ["Suspendu", "brick"],
  REJECTED: ["Refusé", "neutral"],
};
export function ShopStatusPill({ status }: { status: string }) {
  const [label, tone] = SHOP_STATUS[status] ?? [status, "neutral"];
  return (
    <Pill tone={tone} dot>
      {label}
    </Pill>
  );
}

/* ─────────────────────────── Amounts, hashes, addresses ─────────────────────────── */
export function Amount({ wei, className }: { wei: string | bigint | null | undefined; className?: string }) {
  return (
    <span className={cx("font-mono tabular", className)}>
      {eth(wei)}
      <span className="ml-1 text-muted">ETH</span>
    </span>
  );
}

export function Hash({ value, full, className, label }: { value: string | null | undefined; full?: boolean; className?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  if (!value) return <span className="text-faint">—</span>;
  return (
    <span className={cx("inline-flex max-w-full items-center gap-1 font-mono text-[13px] text-ink-2", className)}>
      <span className={full ? "break-all" : "truncate"} title={value}>
        {full ? value : shortHash(value)}
      </span>
      <button
        type="button"
        onClick={() =>
          navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          })
        }
        className="shrink-0 rounded p-0.5 text-faint hover:bg-sunken hover:text-ink"
        aria-label={`Copier ${label ?? "la valeur"}`}
      >
        {copied ? <Check className="size-3.5 text-green" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}

/* ─────────────────────────── Layout helpers ─────────────────────────── */
export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 text-[13px] text-muted">{eyebrow}</div>}
        <h1 className="text-[26px] font-semibold leading-tight">{title}</h1>
        {description && <div className="mt-1.5 max-w-2xl text-muted">{description}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, description, actions, children, className, id }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section className={cx("space-y-4", className)} id={id}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            {title && <h2 className="text-[16px] font-semibold">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-lg border border-line bg-surface", className)}>{children}</div>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-[14px] text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ label = "Chargement" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-[14px] text-muted" role="status">
      <Loader2 className="size-4 animate-spin" /> {label}…
    </div>
  );
}

export function Notice({ tone = "neutral", title, children, action, icon }: { tone?: Tone; title?: ReactNode; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  const border: Record<Tone, string> = {
    neutral: "border-line bg-sunken/60",
    accent: "border-accent/25 bg-accent-soft/60",
    amber: "border-amber/25 bg-amber-soft/70",
    brick: "border-brick/25 bg-brick-soft/70",
    green: "border-green/25 bg-green-soft/70",
  };
  return (
    <div className={cx("flex gap-3 rounded-md border px-4 py-3 text-[14px]", border[tone])}>
      {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={cx("text-ink-2", !!title && "mt-0.5")}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div className="flex gap-6 overflow-x-auto border-b border-line [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cx("-mb-px whitespace-nowrap border-b-2 pb-2.5 text-[14px] font-medium transition-colors", value === it.value ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink")}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/30 px-4 py-[8vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal
        aria-label={title}
        className={cx("w-full rounded-lg border border-line bg-surface shadow-[0_12px_40px_-12px_rgba(27,29,38,0.3)]", wide ? "max-w-2xl" : "max-w-lg")}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-muted hover:bg-sunken hover:text-ink" aria-label="Fermer">
            <X className="size-4" />
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function KeyValue({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cx("grid grid-cols-[minmax(0,11rem)_1fr] gap-x-6 gap-y-2.5 text-[14px]", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ShopLogo({ name, url, size = 48 }: { name: string; url: string | null; size?: number }) {
  if (url) return <img src={url} alt="" className="shrink-0 rounded-md border border-line object-cover" style={{ width: size, height: size }} />;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span className="inline-flex shrink-0 items-center justify-center rounded-md bg-accent-soft font-serif font-semibold text-accent-ink" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {initials}
    </span>
  );
}

export function ErrorNotice({ error }: { error: unknown }) {
  if (!error) return null;
  return <Notice tone="brick">{error instanceof Error ? error.message : "Une erreur est survenue"}</Notice>;
}
