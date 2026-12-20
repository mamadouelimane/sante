import { Badge, Card, LinkButton, Notice, PageHeader } from "@/components/ui";
import { dateTimeFr } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { escalationLabel, escalationTeam, type Escalation } from "./data";

export const metadata = { title: "Historique des escalades" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin","medecin","infirmier","direction"]);
  const sp = await searchParams;
  const team = escalationTeam(sp.equipe);
  const { data, error } = await (await createClient()).rpc("list_samu_escalations", { p_team: team, p_call: sp.appel || null });
  return <>
    <PageHeader title={`Escalades · ${team === "samu" ? "SAMU" : "Urgences"}`}
      actions={<><LinkButton variant="secondary" href="/samu/escalades?equipe=samu">SAMU</LinkButton>
        <LinkButton variant="secondary" href="/samu/escalades?equipe=urgences">Urgences</LinkButton></>} />
    {error ? <Notice tone="danger">Historique indisponible.</Notice> :
      <div className="grid gap-3 sm:grid-cols-2">
        {((data ?? []) as Escalation[]).map(r => <Card key={r.incident_id} title={`Appel n° ${r.call_number} · ${escalationLabel(r.kind)}`}>
          <div className="space-y-2 break-words">
            <Badge tone={r.closed_at ? "ok" : "warn"}>{r.closed_at ? "Clôturée" : r.handled_at ? "En traitement" : "À prendre en charge"}</Badge>
            <p className="text-sm text-muted">Escaladée le {dateTimeFr(r.escalated_at)}</p>
            <LinkButton variant="secondary" href={`/samu/escalades/${r.incident_id}?equipe=${team}`}>Ouvrir l’historique</LinkButton>
          </div>
        </Card>)}
        {!data?.length && <Notice>Aucune escalade visible pour cette équipe.</Notice>}
      </div>}
  </>;
}
