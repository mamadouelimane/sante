import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { checkRestraint, endRestraint, renewRestraint, startRestraint } from "../actions";

export const metadata = { title: "Isolement et contention" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { debut: "Mesure décidée : surveillance toutes les 2 heures.", surveillance: "Surveillance tracée.", renouvellement: "Mesure renouvelée après examen.", fin: "Mesure levée." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  await supabase.rpc("mh_escalate");
  const [{ data: open }, { data: past }] = await Promise.all([
    supabase.from("mh_restraints").select("*, patient:patients(first_name, last_name, file_number), checks:mh_restraint_checks(checked_at, observations, needs_met)").is("ended_at", null).order("started_at"),
    supabase.from("mh_restraints").select("id, kind, started_at, ended_at, renewals, patient:patients(first_name, last_name)").not("ended_at", "is", null).order("started_at", { ascending: false }).limit(30),
  ]);
  const doctor = can(staff, ["admin", "medecin"]), care = can(staff, ["admin", "medecin", "infirmier"]);
  return (
    <>
      <PageHeader title="Isolement et contention" subtitle="Mesures de dernier recours : décision médicale motivée, durée limitée (isolement 12 h, contention 6 h), surveillance toutes les 2 heures, registre" actions={<LinkButton variant="secondary" href="/sante-mentale">Santé mentale</LinkButton>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {(open ?? []).map((r) => {
        const checks = ((r.checks ?? []) as { checked_at: string; observations: string; needs_met: boolean }[]).sort((a, b) => b.checked_at.localeCompare(a.checked_at));
        const last = checks[0]?.checked_at ?? r.started_at;
        const late = Date.now() - new Date(last).getTime() > 2 * 3600000;
        const expired = new Date(r.expires_at).getTime() < Date.now();
        return (
          <Card key={r.id} title={`${r.kind === "isolement" ? "Isolement" : "Contention"} · ${fullName(r.patient as unknown as { first_name: string; last_name: string })}`} className="mb-4">
            <div className="flex flex-col gap-2 text-sm" data-restraint={r.kind}>
              <p>Depuis {dateTimeFr(r.started_at)} · échéance {dateTimeFr(r.expires_at)} {expired && <Badge tone="danger">Décision expirée</Badge>} {late && <span data-late><Badge tone="danger">Surveillance en retard</Badge></span>} {r.renewals > 0 && <Badge>{r.renewals} renouvellement(s)</Badge>}</p>
              <p className="whitespace-pre-line text-xs">Motif : {r.reason}<br />Alternatives tentées : {r.alternatives}</p>
              <ul className="text-xs">{checks.slice(0, 5).map((c, i) => <li key={i}>{dateTimeFr(c.checked_at)} · {c.observations}{c.needs_met ? " · besoins assurés" : " · besoins NON assurés"}</li>)}</ul>
              {care && <form action={checkRestraint.bind(null, r.id)} className="flex flex-wrap items-end gap-2" data-check-form><Input name="obs" placeholder="TA 12/7, calme, peau saine, hydraté" className="w-80" /><label className="flex items-center gap-1 text-xs"><input type="checkbox" name="needs" />Besoins (boire, éliminer) assurés</label><Submit variant="secondary">Tracer la surveillance</Submit></form>}
              {doctor && <form action={renewRestraint.bind(null, r.id)} className="flex flex-wrap items-end gap-2" data-renew-form><Input name="reason" placeholder="Réévaluation : persistance du danger" className="w-80" /><Submit variant="secondary">Renouveler</Submit></form>}
              {care && <form action={endRestraint.bind(null, r.id)} className="flex flex-wrap items-end gap-2"><Input name="note" placeholder="Apaisement, reprise du dialogue" className="w-80" /><Submit variant="ghost">Lever la mesure</Submit></form>}
            </div>
          </Card>
        );
      })}
      {doctor && (
        <Card title="Décider une mesure" className="mb-6">
          <form action={startRestraint} className="grid gap-3 sm:grid-cols-2" data-start-form>
            <Field label="N° de dossier"><Input name="file" required /></Field>
            <Field label="Mesure"><Select name="kind"><option value="isolement">Isolement (12 h)</option><option value="contention">Contention (6 h)</option></Select></Field>
            <Field label="Motif : danger imminent" className="sm:col-span-2"><Textarea name="reason" rows={2} /></Field>
            <Field label="Alternatives tentées" className="sm:col-span-2"><Textarea name="alternatives" rows={2} /></Field>
            <div><Submit>Décider la mesure</Submit></div>
          </form>
        </Card>
      )}
      <Card title="Registre (30 dernières mesures levées)">
        <ul className="text-sm">{(past ?? []).map((r) => <li key={r.id}>{dateTimeFr(r.started_at)} → {dateTimeFr(r.ended_at)} · {r.kind} · {fullName(r.patient as unknown as { first_name: string; last_name: string })}{r.renewals ? ` · ${r.renewals} renouvellement(s)` : ""}</li>)}</ul>
      </Card>
    </>
  );
}
