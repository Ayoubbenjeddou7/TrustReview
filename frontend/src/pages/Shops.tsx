import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { api, qs } from "@/lib/api";
import { rating } from "@/lib/format";
import type { Page, Shop } from "@/lib/types";
import { Button, Empty, ErrorNotice, Input, PageHeader, Select, ShopLogo, ShopStatusPill, Spinner, Stars } from "@/components/ui";

export function Shops() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const filters = { q: params.get("q") ?? "", category: params.get("category") ?? "", city: params.get("city") ?? "", sort: params.get("sort") ?? "rating", page: Number(params.get("page") ?? 1) };
  const set = (patch: Record<string, string | number>) => {
    const next = { ...filters, page: 1, ...patch };
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== "" && v !== 1 && v !== "rating").map(([k, v]) => [k, String(v)])));
  };

  const { data: options } = useQuery({ queryKey: ["shop-filters"], queryFn: () => api.get<{ categories: string[]; cities: string[] }>("/shops/filters") });
  const { data, isLoading, error } = useQuery({
    queryKey: ["shops", filters],
    queryFn: () => api.get<Page<Shop>>(`/shops${qs({ ...filters, pageSize: 12 })}`),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader title="Commerces" description="Chaque note vient d'un client qui a réellement payé. Les avis masqués par la modération ne comptent pas dans la moyenne." />

      <form
        className="mb-6 flex flex-wrap gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          set({ q });
        }}
      >
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou catégorie" className="pl-9" aria-label="Rechercher" />
        </div>
        <Select value={filters.category} onChange={(e) => set({ category: e.target.value })} className="w-auto" aria-label="Catégorie">
          <option value="">Toutes catégories</option>
          {options?.categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Select value={filters.city} onChange={(e) => set({ city: e.target.value })} className="w-auto" aria-label="Ville">
          <option value="">Toutes villes</option>
          {options?.cities.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Select value={filters.sort} onChange={(e) => set({ sort: e.target.value })} className="w-auto" aria-label="Tri">
          <option value="rating">Mieux notés</option>
          <option value="reviews">Plus d'avis</option>
          <option value="recent">Plus récents</option>
        </Select>
        <Button type="submit" variant="secondary">
          Rechercher
        </Button>
      </form>

      <ErrorNotice error={error} />
      {isLoading ? (
        <Spinner />
      ) : !data?.items.length ? (
        <Empty title="Aucun commerce trouvé">Modifiez la recherche ou les filtres.</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((s) => (
            <Link key={s.id} to={`/commerces/${s.id}`} className="flex flex-col rounded-lg border border-line bg-surface p-5 transition-colors hover:border-line-strong">
              <div className="flex items-start gap-3">
                <ShopLogo name={s.name} url={s.logoUrl} />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.name}</p>
                  <p className="text-[13px] text-muted">
                    {s.category} · {s.city}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <Stars value={s.average} />
                <span className="font-medium">{rating(s.average)}</span>
                <span className="text-[13px] text-muted">({s.visibleCount} avis)</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {s.status === "SUSPENDED" && <ShopStatusPill status="SUSPENDED" />}
                {s.hiddenCount > 0 && <span className="text-[12px] text-muted">{s.hiddenCount} avis masqué{s.hiddenCount > 1 ? "s" : ""} par la modération</span>}
              </div>
            </Link>
          ))}
        </div>
      )}

      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3 text-[14px]">
          <Button variant="secondary" size="sm" disabled={filters.page <= 1} onClick={() => set({ page: filters.page - 1 })}>
            Précédent
          </Button>
          <span className="text-muted">
            Page {filters.page} / {pages}
          </span>
          <Button variant="secondary" size="sm" disabled={filters.page >= pages} onClick={() => set({ page: filters.page + 1 })}>
            Suivant
          </Button>
        </div>
      )}
    </div>
  );
}
