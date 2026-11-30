import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Eye, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { LOCAL_DEPLOYMENT, readContract } from "@/lib/contract";
import { useConfig } from "@/lib/wallet";
import { dateTime, eth, REASON_LABEL } from "@/lib/format";
import type { Review } from "@/lib/types";
import { Button, ErrorNotice, Hash, Input, KeyValue, Notice, PageHeader, Panel, Section, Spinner, Stars, cx } from "@/components/ui";

const REASONS = [null, "ABUSE", "PERSONAL_DATA", "SPAM", "OFF_TOPIC"];

interface ChainReview {
  author: string;
  shopId: number;
  purchaseId: number;
  rating: number;
  comment: string;
  version: number;
  originalRating: number;
  originalComment: string;
  createdAt: number;
  reply: string;
  hidden: boolean;
  hideReason: string | null;
  replyHidden: boolean;
  refunded: boolean;
  amountWei: string;
}

/**
 * Public verification. The browser reads the review DIRECTLY from the smart
 * contract (JSON-RPC to the node, address from the frontend's own copy of the
 * deployment), then compares it with what the site displays. Our backend is
 * not involved in the "blockchain" column.
 */
export function Verify() {
  const params = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(params.id ?? "");
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;

  return (
    <div>
      <PageHeader
        title="Vérifier un avis"
        description="Votre navigateur lit l'avis directement dans le smart contract, sans passer par notre serveur, puis le compare à ce que le site affiche."
      />
      <form
        className="mb-8 flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (input) navigate(`/verifier/${input}`);
        }}
      >
        <Input inputMode="numeric" placeholder="Numéro de l'avis" value={input} onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))} aria-label="Numéro de l'avis" />
        <Button type="submit">Vérifier</Button>
      </form>
      {valid && <Comparison key={id} id={id} />}
    </div>
  );
}

function Comparison({ id }: { id: number }) {
  const { data: config } = useConfig();
  const [reveal, setReveal] = useState(false);
  const rpcUrl = config?.rpcUrl ?? "http://127.0.0.1:8545";
  const chainId = LOCAL_DEPLOYMENT.chainId;

  const site = useQuery({ queryKey: ["review", id], queryFn: () => api.get<Review>(`/reviews/${id}`), retry: false });
  const chain = useQuery({
    queryKey: ["chain-review", id, rpcUrl],
    retry: false,
    queryFn: async (): Promise<ChainReview> => {
      const c = readContract(rpcUrl, chainId);
      const [r, mReview, mReply] = await Promise.all([c.getReview(id), c.getModeration(id, 0), c.getModeration(id, 1)]);
      const p = await c.getPurchase(r.purchaseId);
      return {
        author: r.author.toLowerCase(),
        shopId: Number(r.shopId),
        purchaseId: Number(r.purchaseId),
        rating: Number(r.rating),
        comment: r.comment,
        version: Number(r.version),
        originalRating: Number(r.originalRating),
        originalComment: r.originalComment,
        createdAt: Number(r.createdAt),
        reply: r.reply,
        hidden: mReview.hidden,
        hideReason: mReview.hidden ? REASONS[Number(mReview.reason)] : null,
        replyHidden: mReply.hidden,
        refunded: p.refunded,
        amountWei: p.amount.toString(),
      };
    },
  });

  if (site.isLoading || chain.isLoading) return <Spinner label="Lecture du contrat" />;
  if (chain.error) {
    return (
      <Notice tone="brick" title="Avis introuvable dans le contrat">
        Aucun avis n° {id} n'existe sur la blockchain (ou le nœud {rpcUrl} est injoignable).
      </Notice>
    );
  }
  const c = chain.data!;
  const s = site.data;

  // Each row carries its own verdict. Hidden text is not displayed by the site
  // (it is not amplified), so it is only compared while it is visible.
  const yesNo = (b: boolean) => (b ? "oui" : "non");
  const rows: { label: string; site: string; chain: string; ok: boolean }[] = s
    ? [
        { label: "Auteur (wallet)", site: s.author, chain: c.author, ok: s.author === c.author },
        { label: "Commerce", site: String(s.shopId), chain: String(c.shopId), ok: s.shopId === c.shopId },
        { label: "Achat", site: String(s.purchaseId), chain: String(c.purchaseId), ok: s.purchaseId === c.purchaseId },
        { label: "Montant payé", site: `${eth(s.purchase.amountWei)} ETH`, chain: `${eth(c.amountWei)} ETH`, ok: s.purchase.amountWei === c.amountWei },
        { label: "Remboursé", site: yesNo(s.purchase.refunded), chain: yesNo(c.refunded), ok: s.purchase.refunded === c.refunded },
        { label: "Date", site: dateTime(s.createdAt), chain: dateTime(new Date(c.createdAt * 1000)), ok: Math.floor(new Date(s.createdAt).getTime() / 1000) === c.createdAt },
        {
          label: "Masqué par la modération",
          site: yesNo(s.hidden),
          chain: c.hidden ? `oui (${REASON_LABEL[c.hideReason ?? ""]})` : "non",
          ok: s.hidden === c.hidden,
        },
        { label: "Version", site: String(s.version), chain: c.version === 1 ? "1 (originale)" : "2 (modifiée une fois)", ok: s.version === c.version },
        { label: "Note", site: s.rating === null ? "non affichée" : `${s.rating}/5`, chain: `${c.rating}/5`, ok: c.hidden || s.rating === c.rating },
        { label: "Commentaire", site: s.comment === null ? "non affiché" : s.comment || "(vide)", chain: c.comment || "(vide)", ok: c.hidden || s.comment === c.comment },
        {
          label: "Réponse du commerçant",
          site: s.reply === null ? (s.replyHidden ? "non affichée" : "(aucune)") : s.reply,
          chain: c.reply || "(aucune)",
          ok: c.replyHidden || (s.reply ?? "") === c.reply,
        },
      ]
    : [];
  const mismatches = rows.filter((r) => !r.ok).length;
  const ok = !!s && mismatches === 0;

  return (
    <div className="space-y-6">
      {!s ? (
        <ErrorNotice error={site.error ?? new Error("Le site ne connaît pas cet avis")} />
      ) : ok ? (
        <Notice tone="green" icon={<CircleCheck className="size-5 text-green" />} title={`L'avis n° ${id} affiché par le site est identique à celui du contrat`}>
          Aucun champ ne diffère. Le serveur de TrustReview ne peut pas présenter une version trafiquée sans que cette page le détecte.
        </Notice>
      ) : (
        <Notice tone="brick" icon={<CircleAlert className="size-5 text-brick" />} title={`${mismatches} écart(s) entre le site et la blockchain`}>
          La base de données du site a été modifiée. Seule la colonne « Blockchain » fait foi.
        </Notice>
      )}

      <Panel className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-[14px]">
          <thead className="border-b border-line text-left text-[13px] text-muted">
            <tr>
              <th className="w-48 px-4 py-2.5 font-medium">Champ</th>
              <th className="px-4 py-2.5 font-medium">Affiché par le site (API)</th>
              <th className="px-4 py-2.5 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-4 text-accent" /> Blockchain (lu par votre navigateur)
                </span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line align-top">
            {rows.map((r) => {
              const isHiddenText = c.hidden && (r.label === "Commentaire" || r.label === "Note");
              const bad = !r.ok;
              return (
                <tr key={r.label} className={bad ? "bg-brick-soft/50" : undefined}>
                  <td className="px-4 py-2.5 text-muted">{r.label}</td>
                  <td className={cx("whitespace-pre-line px-4 py-2.5", bad && "text-brick")}>{r.site}</td>
                  <td className="whitespace-pre-line px-4 py-2.5">
                    {isHiddenText && !reveal ? (
                      <button onClick={() => setReveal(true)} className="inline-flex items-center gap-1.5 text-[13px] text-accent hover:underline">
                        <Eye className="size-3.5" /> Contenu masqué par la modération : afficher le texte conservé dans le contrat
                      </button>
                    ) : r.label === "Note" ? (
                      <span className="inline-flex items-center gap-2">
                        <Stars value={c.rating} size={14} /> {r.chain}
                      </span>
                    ) : (
                      r.chain
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      {c.version > 1 && (
        <Section title="Version d'origine (conservée dans le contrat)">
          <Panel className="p-4 text-[14px]">
            <Stars value={c.originalRating} size={14} />
            <p className="mt-1 whitespace-pre-line">{c.originalComment || "(vide)"}</p>
          </Panel>
        </Section>
      )}

      <Section title="Comment cette vérification fonctionne">
        <Panel className="p-5">
          <KeyValue
            items={[
              ["Contrat lu", <Hash value={LOCAL_DEPLOYMENT.address} full />],
              ["Nœud interrogé", <span className="font-mono text-[13px]">{rpcUrl}</span>],
              ["Appels", <span className="font-mono text-[13px]">getReview({id}) · getModeration({id}, 0|1) · getPurchase({c.purchaseId})</span>],
              ["Adresse du contrat", "copie propre au frontend, écrite au déploiement : la vérification ne dépend pas de notre API"],
            ]}
          />
          {config && config.contract !== LOCAL_DEPLOYMENT.address.toLowerCase() && (
            <Notice tone="amber" title="Attention">
              L'API annonce un autre contrat ({config.contract}) que celui connu du frontend.
            </Notice>
          )}
        </Panel>
      </Section>
    </div>
  );
}
