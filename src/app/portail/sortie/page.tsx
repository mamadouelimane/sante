import Link from "next/link";
import { redirect } from "next/navigation";
import { dateTimeFr } from "@/lib/format";
import { portalSession } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";
import { Submit } from "@/components/submit";
import { acknowledgePlan } from "./actions";

export const metadata = { title: "Mon plan de sortie — portail patient", robots: { index: false } };

type Plan = {
  id: string; version: number; instructions: string; followup: string | null;
  contact: string | null; published_at: string; acknowledged_at: string | null;
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const query = await searchParams;
  const { data, error } = await createServiceClient().rpc("portal_discharge_plans", { p_token: session.token_hash });
  const plans = (data ?? []) as Plan[];
  return <main className="mx-auto max-w-3xl space-y-4 p-4 pb-20">
    <Link className="text-primary underline" href="/portail/espace">← Mon espace</Link>
    <h1 className="text-2xl font-bold">Mes plans de sortie</h1>
    {(error || query.erreur) && <p role="alert">Impossible de charger le plan ou d’enregistrer la confirmation. Actualisez la page.</p>}
    {query.ok && <p role="status">Lecture confirmée.</p>}
    {!error && plans.length === 0 && <p>Aucun plan de sortie publié par votre équipe.</p>}
    {plans.map((plan) => <article key={plan.id} className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <h2 className="text-lg font-bold">Plan publié le {dateTimeFr(plan.published_at)} · Version {plan.version}</h2>
      <section><h3 className="font-semibold">Consignes de sortie</h3><p className="whitespace-pre-wrap">{plan.instructions}</p></section>
      {plan.followup && <section><h3 className="font-semibold">Suivi et organisation du retour</h3><p className="whitespace-pre-wrap">{plan.followup}</p></section>}
      {plan.contact && <section><h3 className="font-semibold">Contacter le service</h3><p>{plan.contact}</p></section>}
      {plan.acknowledged_at ? <p>Lecture confirmée le {dateTimeFr(plan.acknowledged_at)}.</p>
        : <form action={acknowledgePlan.bind(null, plan.id)}><Submit>Confirmer que j’ai lu ce plan</Submit></form>}
    </article>)}
  </main>;
}
