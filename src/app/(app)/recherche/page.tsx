import Link from "next/link";
import { Card, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { aiOn, getAi } from "@/lib/ai-settings";
import { INTENTS, SEARCH_ROLES as ROLES, validatePlan } from "@/lib/nl-search";
import { ask, rate } from "./actions";

export const metadata = { title: "Recherche en langage courant" };
export const dynamic = "force-dynamic";
const EXAMPLES = ["Combien de consultations le mois dernier ?", "Recettes de cette semaine par mode de paiement", "Quelles sont les maladies les plus fréquentes depuis janvier ?",
  "Taux d'occupation des lits", "Nombre d'accouchements par mois cette année", "Quels médicaments sont en rupture ?"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...ROLES]);
  const sp = await searchParams;
  const supabase = await createClient();
  const enabled = aiOn(await getAi(supabase), "recherche");
  let answer = null, refused = null;
  if (sp.plan) {
    let raw: unknown = null;
    try { raw = JSON.parse(Buffer.from(sp.plan, "base64url").toString()); } catch { /* lien abîmé */ }
    const plan = validatePlan(raw, new Date().toISOString().slice(0, 10));
    if (!("error" in plan)) {
      const it = INTENTS[plan.intent];
      if (it.finance && !can(staff, ["admin", "direction", "comptable"])) refused = "Les chiffres financiers sont réservés à la direction et à la comptabilité.";
      else answer = { ...(await it.run(supabase, plan)), intent: it.label };
    }
  }
  return (
    <>
      <PageHeader title="Recherche en langage courant" subtitle="Posez une question sur l'activité de l'hôpital ; la réponse est calculée par l'application à partir de ses propres indicateurs." />
      {!enabled && <Notice tone="warn">La recherche en langage courant n&apos;est pas activée. L&apos;administrateur l&apos;active dans Paramètres, Intelligence artificielle.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok === "merci" && <Notice tone="ok">Merci, la réponse est notée comme juste.</Notice>}
      {sp.ok === "note" && <Notice tone="ok">Merci, la question mal comprise est notée pour amélioration.</Notice>}
      <Card>
        <form action={ask} className="flex flex-wrap gap-2" data-search>
          <Input name="q" defaultValue={sp.q ?? ""} placeholder="Ex. : combien de passages aux urgences la semaine dernière ?" className="min-w-0 flex-1" disabled={!enabled} maxLength={300} />
          <Submit pendingText="Recherche…" disabled={!enabled}>Demander</Submit>
        </form>
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted">
          {EXAMPLES.map((e) => <span key={e} className="rounded-full border border-line px-2 py-1">{e}</span>)}
        </div>
        <p className="mt-3 text-xs text-muted">Seule la question est envoyée au service d&apos;intelligence artificielle, qui choisit l&apos;indicateur et la période. Aucune donnée de l&apos;hôpital ne lui est transmise.</p>
      </Card>
      {sp.inconnu && (
        <Notice tone="warn"><span data-inconnu>Cette question ne correspond à aucun indicateur disponible.</span> Indicateurs possibles : {Object.values(INTENTS).map((i) => i.label.toLowerCase()).join(", ")}.</Notice>
      )}
      {refused && <Notice tone="danger"><span data-refus>{refused}</span></Notice>}
      {answer && (
        <div className="mt-6">
          <Card title={answer.title}>
            <div className="flex flex-col gap-3" data-answer>
              <p className="text-2xl font-semibold" data-headline>{answer.headline}</p>
              {answer.note && <p className="text-xs text-muted">{answer.note}</p>}
              {answer.rows && answer.rows.length > 0 && (
                <Table head={["", ""]}>{answer.rows.map(([k, v]) => <tr key={k}><Td>{k}</Td><Td className="text-right">{v}</Td></tr>)}</Table>
              )}
              <p className="text-xs text-muted">Question comprise comme : indicateur « {answer.intent} » · vérifiez la période ci-dessus. <Link className="text-primary underline" href={answer.href}>Voir le détail</Link></p>
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                <form action={rate.bind(null, sp.q ?? "", answer.title, sp.via ?? "", true)}><Submit variant="ghost" pendingText="…">Bonne réponse</Submit></form>
                <form action={rate.bind(null, sp.q ?? "", answer.title, sp.via ?? "", false)}><Submit variant="ghost" pendingText="…">Question mal comprise</Submit></form>
              </div>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
