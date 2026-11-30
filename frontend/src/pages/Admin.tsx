import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { date, shortAddress } from "@/lib/format";
import { useChainTx } from "@/lib/useChainTx";
import type { AdminOverview, AuditResult, Shop } from "@/lib/types";
import { TxStatus } from "@/components/TxStatus";
import { Amount, Button, Empty, ErrorNotice, Hash, KeyValue, Notice, PageHeader, Panel, Section, ShopLogo, ShopStatusPill, Spinner, Tabs } from "@/components/ui";

export function Admin() {
  const [tab, setTab] = useState<"requests" | "shops" | "platform">("requests");
  const overview = useQuery({ queryKey: ["admin-overview"], queryFn: () => api.get<AdminOverview>("/admin/overview") });
  return (
    <div>
      <PageHeader
        title="Administration"
        description="L'administrateur valide les commerces et retire la commission. Il n'a aucun pouvoir sur les avis : ni suppression, ni modification, ni modération."
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: "requests", label: `Demandes (${overview.data?.shops.PENDING ?? 0})` },
          { value: "shops", label: "Commerces" },
          { value: "platform", label: "Plateforme et audit" },
        ]}
      />
      <div className="mt-6">
        {tab === "requests" && <ShopList status="PENDING" />}
        {tab === "shops" && <ShopList />}
        {tab === "platform" && overview.data && <Platform o={overview.data} />}
      </div>
    </div>
  );
}

function ShopList({ status }: { status?: "PENDING" }) {
  const shops = useQuery({ queryKey: ["admin-shops", status], queryFn: () => api.get<Shop[]>(`/admin/shops${status ? `?status=${status}` : ""}`) });
  if (shops.isLoading) return <Spinner />;
  if (shops.error) return <ErrorNotice error={shops.error} />;
  if (!shops.data?.length) return <Empty title={status ? "Aucune demande en attente" : "Aucun commerce"} />;
  return (
    <Panel className="divide-y divide-line">
      {shops.data.map((s) => (
        <ShopRow key={s.id} shop={s} />
      ))}
    </Panel>
  );
}

function ShopRow({ shop }: { shop: Shop }) {
  const tx = useChainTx();
  const act = (label: string, fn: "approveShop" | "rejectShop" | "suspendShop" | "reinstateShop") => tx.run({ label, send: (c, o) => c[fn](shop.id, o) });
  return (
    <div className="space-y-2 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <ShopLogo name={shop.name} url={shop.logoUrl} size={40} />
          <div>
            <p className="font-medium">
              {shop.status === "ACTIVE" || shop.status === "SUSPENDED" ? <Link to={`/commerces/${shop.id}`} className="hover:underline">{shop.name}</Link> : shop.name}{" "}
              <span className="text-[13px] font-normal text-muted">n° {shop.id}</span>
            </p>
            <p className="text-[13px] text-muted">
              {shop.category} · {shop.city} · <span className="font-mono">{shortAddress(shop.owner)}</span> · demandé le {date(shop.createdAt)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ShopStatusPill status={shop.status} />
          {shop.status === "PENDING" && (
            <>
              <Button size="sm" loading={tx.busy} onClick={() => act("Commerce validé", "approveShop")}>
                Valider
              </Button>
              <Button size="sm" variant="danger" disabled={tx.busy} onClick={() => act("Demande refusée", "rejectShop")}>
                Refuser
              </Button>
            </>
          )}
          {shop.status === "ACTIVE" && (
            <Button size="sm" variant="danger" loading={tx.busy} onClick={() => act("Commerce suspendu", "suspendShop")}>
              Suspendre
            </Button>
          )}
          {shop.status === "SUSPENDED" && (
            <Button size="sm" variant="secondary" loading={tx.busy} onClick={() => act("Commerce réactivé", "reinstateShop")}>
              Réactiver
            </Button>
          )}
        </div>
      </div>
      <TxStatus state={tx.state} onDismiss={tx.reset} />
    </div>
  );
}

function Platform({ o }: { o: AdminOverview }) {
  const tx = useChainTx();
  const { data: me } = useMe();
  const audit = useQuery({ queryKey: ["admin-audit"], queryFn: () => api.get<AuditResult>("/admin/audit"), enabled: false });

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Section title="Contrat">
        <Panel className="p-5">
          <KeyValue
            items={[
              ["Adresse", <Hash value={o.contract} full />],
              ["Administrateur", <Hash value={o.admin} />],
              ["Modérateurs (fixes)", <div className="space-y-1">{o.moderators.map((m) => <Hash key={m} value={m} />)}</div>],
              ["Solde du contrat", <Amount wei={o.contractBalanceWei} />],
              ["Achats / avis", `${o.purchases} / ${o.reviews} (${o.hiddenReviews} masqués)`],
              ["Signalements ouverts", o.openReports],
            ]}
          />
        </Panel>
      </Section>

      <Section title="Commission (2 %)">
        <Panel className="space-y-3 p-5">
          <p className="text-[22px] font-semibold">
            <Amount wei={o.accruedFeesWei} />
          </p>
          <p className="text-[14px] text-muted">Prélevée sur chaque achat. Elle finance la plateforme et rend chaque achat fictif coûteux pour un fraudeur.</p>
          <Button disabled={o.accruedFeesWei === "0" || !me} loading={tx.busy} onClick={() => tx.run({ label: "Commission retirée", send: (c, opts) => c.withdrawFees(me!.address, opts) })}>
            Retirer vers mon wallet
          </Button>
          <TxStatus state={tx.state} onDismiss={tx.reset} />
        </Panel>
      </Section>

      <Section
        title="Audit base de données ↔ blockchain"
        description="Compare chaque commerce et chaque avis de la base avec le contrat. Toute modification manuelle de la base apparaît ici."
        className="lg:col-span-2"
        actions={
          <Button variant="secondary" loading={audit.isFetching} onClick={() => audit.refetch()}>
            Lancer l'audit
          </Button>
        }
      >
        {audit.error && <ErrorNotice error={audit.error} />}
        {audit.data &&
          (audit.data.ok ? (
            <Notice tone="green" icon={<CircleCheck className="size-4 text-green" />} title="Base de données conforme à la blockchain">
              {audit.data.checkedShops} commerces et {audit.data.checkedReviews} avis vérifiés champ par champ.
            </Notice>
          ) : (
            <div className="space-y-3">
              <Notice tone="brick" icon={<CircleAlert className="size-4 text-brick" />} title={`${audit.data.issues.length} écart(s) détecté(s)`}>
                La base a été modifiée en dehors de l'indexeur. La blockchain fait foi : <code className="font-mono text-[13px]">npm run indexer:rebuild</code> reconstruit la base depuis les
                événements du contrat.
              </Notice>
              <Panel className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="border-b border-line text-left text-muted">
                    <tr>
                      <th className="px-4 py-2 font-medium">Élément</th>
                      <th className="px-4 py-2 font-medium">Champ</th>
                      <th className="px-4 py-2 font-medium">Base</th>
                      <th className="px-4 py-2 font-medium">Blockchain</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {audit.data.issues.map((i, k) => (
                      <tr key={k}>
                        <td className="px-4 py-2">
                          {i.kind === "SHOP" ? "Commerce" : "Avis"} {i.id || ""}
                        </td>
                        <td className="px-4 py-2 font-mono">{i.field}</td>
                        <td className="px-4 py-2 text-brick">{String(i.site)}</td>
                        <td className="px-4 py-2 text-green">{String(i.chain)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            </div>
          ))}
      </Section>
    </div>
  );
}
