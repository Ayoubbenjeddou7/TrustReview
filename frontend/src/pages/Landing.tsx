import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, Eraser, Scale, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import type { Page, Shop } from "@/lib/types";
import { rating } from "@/lib/format";
import { Button, ShopLogo, Stars } from "@/components/ui";

const GUARANTEES = [
  {
    icon: BadgeCheck,
    title: "Pas d'avis sans achat",
    text: "Seul un client qui a réellement payé via le smart contract peut noter. Un commerçant ne peut pas acheter chez lui pour s'auto-noter.",
  },
  {
    icon: Eraser,
    title: "Aucune suppression possible",
    text: "Le contrat ne contient aucune fonction pour effacer un avis. Ni le commerçant, ni l'administrateur, ni nous-mêmes ne pouvons le faire disparaître.",
  },
  {
    icon: Scale,
    title: "Modération collective et publique",
    text: "Un avis abusif n'est que masqué, et seulement si 2 modérateurs sur 3 votent avec une raison publique. La décision est réversible.",
  },
  {
    icon: ShieldCheck,
    title: "Vérifiable par tous",
    text: "Votre navigateur peut relire n'importe quel avis directement dans le contrat, sans passer par notre serveur.",
  },
];

const STEPS = [
  ["Le client paie", "Le paiement passe par le contrat : 98 % pour le commerçant, 2 % de commission. C'est la preuve d'achat."],
  ["Il laisse un avis", "Une note de 1 à 5 et un commentaire, signés avec son wallet, dans les 90 jours. Un seul avis par achat."],
  ["Le commerçant répond", "Une réponse unique, elle aussi définitive. Il peut rembourser, sans jamais retirer le droit d'avis."],
  ["Tout le monde vérifie", "La moyenne est calculée par le contrat ; la page « Vérifier » compare le site à la blockchain."],
];

export function Landing() {
  const { data } = useQuery({ queryKey: ["shops", "top"], queryFn: () => api.get<Page<Shop>>("/shops?sort=rating&pageSize=3") });

  return (
    <div className="space-y-16">
      <section className="grid items-center gap-10 pt-4 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <p className="mb-3 text-[13px] font-medium uppercase tracking-[0.12em] text-accent">Avis clients sur la blockchain</p>
          <h1 className="font-serif text-[40px] font-semibold leading-[1.1] sm:text-[48px]">Des avis que personne ne peut acheter ni effacer.</h1>
          <p className="mt-5 max-w-xl text-[17px] leading-8 text-ink-2">
            Sur la plupart des plateformes, c'est l'opérateur qui décide quels avis existent. Sur TrustReview, ce sont les règles d'un smart contract : un avis exige
            un achat réel, et il ne peut jamais disparaître.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/commerces">
              <Button icon={<ArrowRight className="size-4" />}>Voir les commerces</Button>
            </Link>
            <Link to="/verifier">
              <Button variant="secondary">Vérifier un avis</Button>
            </Link>
          </div>
        </div>
        <div className="space-y-3">
          {data?.items.map((s) => (
            <Link key={s.id} to={`/commerces/${s.id}`} className="flex items-center gap-4 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-line-strong">
              <ShopLogo name={s.name} url={s.logoUrl} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.name}</p>
                <p className="text-[13px] text-muted">
                  {s.category} · {s.city}
                </p>
              </div>
              <div className="text-right">
                <Stars value={s.average} size={14} />
                <p className="text-[13px] text-muted">
                  {rating(s.average)} · {s.visibleCount} avis
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {GUARANTEES.map((g) => (
          <div key={g.title} className="rounded-lg border border-line bg-surface p-5">
            <g.icon className="size-5 text-accent" />
            <h2 className="mt-3 text-[15px] font-semibold">{g.title}</h2>
            <p className="mt-1.5 text-[14px] leading-6 text-muted">{g.text}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="font-serif text-[26px] font-semibold">Comment ça marche</h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="border-t-2 border-ink pt-4">
              <span className="font-mono text-[13px] text-muted">0{i + 1}</span>
              <h3 className="mt-1 font-semibold">{title}</h3>
              <p className="mt-1.5 text-[14px] leading-6 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
