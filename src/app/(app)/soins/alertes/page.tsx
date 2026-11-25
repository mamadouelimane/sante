import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName, timeFr } from "@/lib/format";
import { ALERT_OUTCOME, ALERT_SOURCE } from "@/lib/care-safety";
import { acknowledgeAlert, reviewAlert } from "../safety-actions";

export const metadata = { title: "Alertes de détérioration" };
export const dynamic = "force-dynamic";
type A = { id: string; source: string; score: number; level: string; detail: string | null; triggered_at: string; due_at: string; acknowledged_at: string | null; reviewed_at: string | null; outcome: string | null; plan: string | null; relances: number; status: string; admission_id: string | null;
  patient: { first_name: string; last_name: string; file_number: string } | null; admission: { ward: { name: string } | null; bed: { number: string } | null } | null; ack: { full_name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  await supabase.rpc("escalate_overdue");
  const sel = "id, source, score, level, detail, triggered_at, due_at, acknowledged_at, reviewed_at, outcome, plan, relances, status, admission_id, patient:patients(first_name, last_name, file_number), admission:admissions(ward:wards(name), bed:beds(number)), ack:profiles!deterioration_alerts_acknowledged_by_fkey(full_name)";
  const [{ data: open }, { data: closed }] = await Promise.all([
    supabase.from("deterioration_alerts").select(sel).neq("status", "close").order("level").order("triggered_at"),
    supabase.from("deterioration_alerts").select(sel).eq("status", "close").order("reviewed_at", { ascending: false }).limit(20),
  ]);
  const now = Date.now();
  const doctor = can(staff, ["admin", "medecin"]);
  return (
    <>
      <PageHeader title="Alertes de détérioration" subtitle="NEWS2 (adulte), PEWS (enfant), MEOWS (obstétrique) : prise en charge chronométrée, examen médical tracé" actions={<LinkButton variant="secondary" href="/soins/securite">Tableau de bord sécurité</LinkButton>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "prise" ? "Prise en charge enregistrée." : "Examen médical enregistré, alerte close."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title={`En cours (${(open ?? []).length})`} className="mb-6">
        {(open ?? []).length === 0 ? <p className="text-sm text-muted">Aucune alerte en cours.</p> : (
          <ul className="flex flex-col gap-3">{((open ?? []) as unknown as A[]).map((x) => {
            const late = !x.acknowledged_at && +new Date(x.due_at) < now;
            return (
              <li key={x.id} className={`rounded-xl border p-3 ${late ? "border-danger bg-danger-soft/30" : "border-line"}`} data-alert={x.status} data-alert-id={x.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={x.level === "eleve" ? "danger" : "warn"}>{ALERT_SOURCE[x.source]} {x.source === "meows" ? "" : x.score}</Badge>
                  <b>{x.patient ? fullName(x.patient) : "—"}</b><span className="text-sm text-muted">{x.patient?.file_number} · {x.admission?.ward?.name ?? ""}{x.admission?.bed ? ` · lit ${x.admission.bed.number}` : ""}</span>
                  {x.detail && <span className="text-sm">{x.detail}</span>}
                </div>
                <p className="mt-1 text-sm">Déclenchée à {timeFr(x.triggered_at)} · {x.level === "eleve" ? "évaluation immédiate" : "examen médical dans l'heure"} ·{" "}
                  {x.acknowledged_at ? <span>pris en charge en {Math.round((+new Date(x.acknowledged_at) - +new Date(x.triggered_at)) / 60e3)} min par {x.ack?.full_name}</span>
                    : <span className={late ? "font-semibold text-danger" : ""}>{late ? `EN RETARD de ${Math.round((now - +new Date(x.due_at)) / 60e3)} min` : `réponse attendue avant ${timeFr(x.due_at)}`}</span>}
                  {x.relances > 0 && <span className="text-danger"> · {x.relances} relance(s)</span>}</p>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  {!x.acknowledged_at && <form action={acknowledgeAlert.bind(null, x.id)}><input type="hidden" name="back" value="/soins/alertes" /><Submit className="h-9" data-ack>Je prends en charge</Submit></form>}
                  {x.admission_id && <Link className="text-sm text-primary" href={`/chevet/${x.admission_id}`}>Chevet</Link>}
                  {doctor && (
                    <form action={reviewAlert.bind(null, x.id)} className="flex flex-wrap items-end gap-2" data-review>
                      <input type="hidden" name="back" value="/soins/alertes" />
                      <Field label="Décision"><Select name="outcome" defaultValue="surveillance">{Object.entries(ALERT_OUTCOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                      <Field label="Plan"><Input name="plan" placeholder="Traitement, fréquence de surveillance…" className="w-72" /></Field>
                      <Submit variant="secondary" className="h-10">Examen médical fait</Submit>
                    </form>)}
                </div>
              </li>);
          })}</ul>)}
      </Card>
      <Card title="Dernières alertes closes">
        <Table head={["Patient", "Score", "Déclenchée", "Prise en charge", "Décision"]} empty="Aucune.">
          {((closed ?? []) as unknown as A[]).map((x) => <tr key={x.id}><Td className="text-sm">{x.patient ? fullName(x.patient) : "—"}</Td><Td><Badge tone={x.level === "eleve" ? "danger" : "warn"}>{ALERT_SOURCE[x.source]} {x.score}</Badge></Td>
            <Td className="text-sm">{dateTimeFr(x.triggered_at)}</Td><Td className="text-sm">{x.acknowledged_at ? `${Math.round((+new Date(x.acknowledged_at) - +new Date(x.triggered_at)) / 60e3)} min` : "—"}</Td><Td className="text-sm">{x.outcome ? ALERT_OUTCOME[x.outcome] : ""}{x.plan ? ` · ${x.plan}` : ""}</Td></tr>)}
        </Table>
      </Card>
    </>
  );
}
