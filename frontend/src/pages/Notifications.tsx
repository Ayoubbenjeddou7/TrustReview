import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { relative } from "@/lib/format";
import type { Notification } from "@/lib/types";
import { Button, Empty, PageHeader, Panel, Spinner, cx } from "@/components/ui";

export function Notifications() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["notifications"], queryFn: () => api.get<Notification[]>("/notifications") });
  const markAll = async () => {
    await api.post("/notifications/read", {});
    await qc.invalidateQueries();
  };
  const open = (n: Notification) => !n.read && api.post("/notifications/read", { id: n.id }).then(() => qc.invalidateQueries());

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Générées par l'indexeur à partir des événements du contrat."
        actions={
          list.data?.some((n) => !n.read) && (
            <Button variant="secondary" onClick={markAll}>
              Tout marquer comme lu
            </Button>
          )
        }
      />
      {list.isLoading ? (
        <Spinner />
      ) : !list.data?.length ? (
        <Empty title="Aucune notification" />
      ) : (
        <Panel className="divide-y divide-line">
          {list.data.map((n) => (
            <Link key={n.id} to={n.link} onClick={() => open(n)} className={cx("flex items-start justify-between gap-4 px-5 py-3.5 hover:bg-sunken/50", !n.read && "bg-accent-soft/40")}>
              <span className="flex items-start gap-3 text-[14px]">
                <span className={cx("mt-2 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} aria-hidden />
                {n.message}
              </span>
              <span className="shrink-0 text-[13px] text-muted">{relative(n.createdAt)}</span>
            </Link>
          ))}
        </Panel>
      )}
    </div>
  );
}
