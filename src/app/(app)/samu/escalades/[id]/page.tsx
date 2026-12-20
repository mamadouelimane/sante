import { notFound } from "next/navigation";
import { Card, Field, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateTimeFr } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { escalationLabel, escalationTeam, type Escalation } from "../data";
import { manageEscalation } from "./actions";

export const metadata = { title: "Traitement de l’escalade" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>>;
}) {
  await requireRole(["admin","medecin","infirmier","direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const team = escalationTeam(sp.equipe);
  const { data: r, error } = await (await createClient()).rpc("list_samu_escalations", { p_team: team, p_incident: id }).maybeSingle<Escalation>();
  if (error && error.code !== "22P02") throw new Error("Historique indisponible.");
  if (!r) notFound();

  return <div className="mx-auto max-w-3xl space-y-4">
    <PageHeader title={`Appel n° ${r.call_number} · ${escalationLabel(r.kind)}`} subtitle={team === "samu" ? "SAMU" : "Urgences"}
      actions={<LinkButton variant="secondary" href={`/samu/escalades?equipe=${team}`}>Toutes les escalades</LinkButton>} />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">{sp.ok === "cloture" ? "Escalade clôturée." : "Prise en charge enregistrée."}</Notice>}
    <Card title="Historique">
      <dl className="space-y-3 break-words">
        <div><dt className="font-semibold">Escalade envoyée</dt><dd>{dateTimeFr(r.escalated_at)}</dd></div>
        {r.received_at && <div><dt className="font-semibold">Accusé de réception</dt><dd>{dateTimeFr(r.received_at)}</dd></div>}
        {r.handled_at && <div><dt className="font-semibold">Prise en charge</dt><dd>{r.handled_by} · {dateTimeFr(r.handled_at)}</dd></div>}
        {r.closed_at && <div><dt className="font-semibold">Clôture</dt><dd>{r.closed_by} · {dateTimeFr(r.closed_at)}</dd><dd className="mt-1 whitespace-pre-wrap">{r.closure_reason}</dd></div>}
        <div><dt className="font-semibold">État du suivi opérationnel</dt><dd>{r.resolved_at ? `Incident terminé le ${dateTimeFr(r.resolved_at)}` : "Incident toujours actif"}</dd></div>
      </dl>
    </Card>
    {r.may_manage && !r.closed_at && <Card title="Traitement">
      {r.handled_at ? <form action={manageEscalation.bind(null,id,team,"cloture")} className="grid gap-3">
        <Field label="Motif de clôture"><Textarea name="reason" required minLength={3} maxLength={500} rows={4} /></Field>
        <div><Submit>Clôturer l’escalade</Submit></div>
      </form> : <form action={manageEscalation.bind(null,id,team,"prise_en_charge")}><Submit>Prendre en charge l’escalade</Submit></form>}
    </Card>}
  </div>;
}
