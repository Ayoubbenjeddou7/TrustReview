import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useConfig } from "@/lib/wallet";
import { dateTime, REASON_INDEX, REASON_LABEL, shortAddress } from "@/lib/format";
import { useChainTx } from "@/lib/useChainTx";
import type { HideReason, ModerationDecision, QueueItem } from "@/lib/types";
import { TxStatus } from "@/components/TxStatus";
import { Button, Empty, ErrorNotice, Hash, Notice, PageHeader, Panel, Pill, Section, Select, Spinner, Stars, Tabs } from "@/components/ui";

export function Moderation() {
  const [tab, setTab] = useState<"queue" | "history">("queue");
  const { data: config } = useConfig();
  return (
    <div>
      <PageHeader
        title="Modération"
        description={
          <>
            Trois modérateurs sont fixés dans le contrat au déploiement. Un contenu est masqué ou rétabli quand <strong>{config?.rules.moderationQuorum ?? 2} sur 3</strong>{" "}
            votent dans le même sens. Masquer n'efface rien : le texte reste dans le contrat.
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: "queue", label: "File de modération" },
          { value: "history", label: "Décisions publiques" },
        ]}
      />
      <div className="mt-6">{tab === "queue" ? <Queue /> : <History />}</div>
    </div>
  );
}

function Queue() {
  const queue = useQuery({ queryKey: ["moderation-queue"], queryFn: () => api.get<QueueItem[]>("/moderation/queue"), refetchInterval: 5000 });
  if (queue.isLoading) return <Spinner />;
  if (queue.error) return <ErrorNotice error={queue.error} />;
  const items = queue.data ?? [];
  const pending = items.filter((i) => !(i.hidden && i.votesInRound === 0));
  const settled = items.filter((i) => i.hidden && i.votesInRound === 0);
  return (
    <div className="space-y-10">
      <Section title="À traiter" description="Contenus signalés et votes en cours.">
        {pending.length === 0 ? (
          <Empty title="Rien à modérer">Les contenus signalés et les votes en cours apparaîtront ici.</Empty>
        ) : (
          <div className="space-y-4">
            {pending.map((item) => (
              <QueueCard key={`${item.reviewId}-${item.target}`} item={item} />
            ))}
          </div>
        )}
      </Section>
      {settled.length > 0 && (
        <Section title="Contenus masqués" description="Une erreur de modération se corrige : 2 votes « rétablir » rendent le contenu de nouveau visible.">
          <div className="space-y-4">
            {settled.map((item) => (
              <QueueCard key={`${item.reviewId}-${item.target}`} item={item} />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function QueueCard({ item }: { item: QueueItem }) {
  const tx = useChainTx();
  const top = (Object.entries(item.reasons).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] as HideReason | undefined) ?? "ABUSE";
  const [reason, setReason] = useState<HideReason>(top);
  const targetIndex = item.target === "REVIEW" ? 0 : 1;

  const vote = () =>
    tx.run(
      item.proposal === "HIDE"
        ? { label: "Vote « masquer » enregistré", send: (c, o) => c.voteHide(item.reviewId, targetIndex, REASON_INDEX[reason], o) }
        : { label: "Vote « rétablir » enregistré", send: (c, o) => c.voteRestore(item.reviewId, targetIndex, o) },
    );

  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">
            {item.target === "REVIEW" ? "Avis" : "Réponse du commerçant à l'avis"} n° {item.reviewId} ·{" "}
            <Link to={`/commerces/${item.shopId}#avis-${item.reviewId}`} className="link">
              {item.shopName}
            </Link>
          </p>
          <p className="text-[13px] text-muted">
            {item.target === "REVIEW" ? <>Auteur <span className="font-mono">{shortAddress(item.author)}</span></> : <>Commerçant <span className="font-mono">{shortAddress(item.shopOwner)}</span></>} ·{" "}
            {dateTime(item.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {item.hidden ? <Pill tone="brick">Masqué · {REASON_LABEL[item.hideReason ?? ""]}</Pill> : <Pill tone="green">Visible</Pill>}
          <Pill tone={item.votesInRound > 0 ? "amber" : "neutral"}>
            {item.votesInRound}/2 vote{item.votesInRound > 1 ? "s" : ""} pour {item.proposal === "HIDE" ? "masquer" : "rétablir"}
          </Pill>
        </div>
      </div>

      <blockquote className="mt-4 rounded-md border-l-2 border-line-strong bg-sunken/60 px-4 py-3 text-[15px]">
        {item.target === "REVIEW" && <Stars value={item.rating} size={14} className="mb-1" />}
        <p className="whitespace-pre-line">{item.text || <em className="text-faint">Sans commentaire</em>}</p>
      </blockquote>

      {item.reports.length > 0 && (
        <div className="mt-3 text-[13px] text-muted">
          <span className="font-medium text-ink-2">{item.reports.length} signalement{item.reports.length > 1 ? "s" : ""} :</span>{" "}
          {Object.entries(item.reasons)
            .map(([r, n]) => `${REASON_LABEL[r]} (${n})`)
            .join(", ")}
          {item.reports.some((r) => r.note) && (
            <ul className="mt-1 list-disc pl-5">
              {item.reports
                .filter((r) => r.note)
                .map((r, i) => (
                  <li key={i}>« {r.note} »</li>
                ))}
            </ul>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {item.conflict ? (
          <Notice tone="amber">Conflit d'intérêts : vous êtes l'auteur ou le commerçant concerné, le contrat refusera votre vote.</Notice>
        ) : item.iVoted ? (
          <p className="text-[14px] text-muted">Vous avez déjà voté. En attente d'un deuxième modérateur.</p>
        ) : (
          <>
            {item.proposal === "HIDE" && (
              <Select value={reason} onChange={(e) => setReason(e.target.value as HideReason)} className="w-auto" aria-label="Raison publique">
                {Object.entries(REASON_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            )}
            <Button variant={item.proposal === "HIDE" ? "danger" : "secondary"} loading={tx.busy} onClick={vote}>
              {item.proposal === "HIDE" ? "Voter pour masquer" : "Voter pour rétablir"}
            </Button>
          </>
        )}
      </div>
      <TxStatus state={tx.state} onDismiss={tx.reset} className="mt-3" />
    </Panel>
  );
}

function History() {
  const history = useQuery({ queryKey: ["moderation-history"], queryFn: () => api.get<ModerationDecision[]>("/moderation/history") });
  if (history.isLoading) return <Spinner />;
  if (!history.data?.length) return <Empty title="Aucune décision pour l'instant" />;
  return (
    <Section description="Chaque décision est un événement du contrat : publique, datée, et attribuée aux modérateurs qui l'ont votée.">
      <Panel className="divide-y divide-line">
        {history.data.map((d) => (
          <div key={d.txHash + d.target} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[14px]">
            <div>
              <p>
                <Pill tone={d.decision === "HIDDEN" ? "brick" : "green"}>{d.decision === "HIDDEN" ? "Masqué" : "Rétabli"}</Pill>{" "}
                <Link to={`/verifier/${d.reviewId}`} className="link">
                  {d.target === "REVIEW" ? "Avis" : "Réponse"} n° {d.reviewId}
                </Link>
                {d.reason && <span className="text-muted"> · {REASON_LABEL[d.reason]}</span>}
              </p>
              <p className="mt-0.5 text-[13px] text-muted">
                {dateTime(d.at)} · votes de {d.voters.map(shortAddress).join(" et ") || "—"}
              </p>
            </div>
            <Hash value={d.txHash} label="le hash de transaction" />
          </div>
        ))}
      </Panel>
    </Section>
  );
}
