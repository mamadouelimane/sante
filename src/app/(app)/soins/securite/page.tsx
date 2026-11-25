import Link from "next/link";
import { Badge, Card, Input, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { ACUITY_HOURS, DEVICE } from "@/lib/care-safety";

export const metadata = { title: "Sécurité des soins" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10), from = sp.du ?? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data: ind }, { data: adms }, { data: wards }] = await Promise.all([
    supabase.rpc("care_safety_indicators", { p_from: from, p_to: to }),
    supabase.from("admissions").select("id, admitted_at, ward_id, patient:patients(first_name, last_name, file_number), assess:risk_assessments(kind), acuity:acuity_scores(scored_on, level), devices:invasive_devices(id, kind, inserted_at, removed_at, checks:device_checks(checked_on))").eq("status", "en_cours"),
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
  ]);
  const i = (ind ?? {}) as Record<string, number | null>;
  type A = { id: string; admitted_at: string; ward_id: string; patient: { first_name: string; last_name: string; file_number: string } | null; assess: { kind: string }[]; acuity: { scored_on: string; level: number }[]; devices: { id: string; kind: string; inserted_at: string; removed_at: string | null; checks: { checked_on: string }[] }[] };
  const rows = ((adms ?? []) as unknown as A[]).filter((a) => a.patient);
  const missing = rows.filter((a) => !["braden", "morse"].every((k) => a.assess.some((x) => x.kind === k)) && Date.now() - +new Date(a.admitted_at) > 864e5);
  const devTodo = rows.flatMap((a) => a.devices.filter((d) => !d.removed_at && !d.checks.some((c) => c.checked_on === today)).map((d) => ({ a, d })));
  const devOver = rows.flatMap((a) => a.devices.filter((d) => !d.removed_at && DEVICE[d.kind].maxDays !== null && (Date.now() - +new Date(d.inserted_at)) / 864e5 >= DEVICE[d.kind].maxDays!).map((d) => ({ a, d })));
  const byWard = (wards ?? []).map((w) => {
    const ps = rows.filter((a) => a.ward_id === w.id);
    const hours = ps.reduce((s, a) => s + ACUITY_HOURS[a.acuity.find((x) => x.scored_on === today)?.level ?? 2], 0);
    return { w, n: ps.length, scored: ps.filter((a) => a.acuity.some((x) => x.scored_on === today)).length, hours };
  }).filter((x) => x.n > 0);
  return (
    <>
      <PageHeader title="Sécurité des soins" subtitle={`Indicateurs du ${dateFr(from)} au ${dateFr(to)} et actions à faire aujourd'hui`} actions={<LinkButton href="/soins/alertes">Alertes de détérioration</LinkButton>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:grid-cols-6" data-care-indicators>
        <Stat label="Administrations avec bracelet scanné" value={pct(Number(i.bracelet ?? 0), Number(i.given ?? 0))} hint={`${i.given ?? 0} administrations`} />
        <Stat label="Avec boîte scannée" value={pct(Number(i.box ?? 0), Number(i.given ?? 0))} />
        <Stat label="Écart d'horaire > 1 h" value={i.late ?? 0} />
        <Stat label="Alertes de détérioration" value={i.alerts ?? 0} hint={`${i.alerts_high ?? 0} élevées · ${pct(Number(i.ack_on_time ?? 0), Number(i.alerts ?? 0))} prises en charge à temps`} />
        <Stat label="Délai médian de prise en charge" value={i.median_ack_min !== null && i.median_ack_min !== undefined ? `${Math.round(Number(i.median_ack_min))} min` : "—"} />
        <Stat label="Chutes · escarres · erreurs médicamenteuses" value={`${i.falls ?? 0} · ${i.pressure ?? 0} · ${i.med_errors ?? 0}`} hint={`${i.devices_open ?? 0} dispositifs en place · ${i.device_days ?? 0} jours-dispositif`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={`Évaluations Braden et Morse manquantes (${missing.length})`}>
          <ul className="space-y-1 text-sm" data-missing>{missing.map((a) => <li key={a.id}><Link className="text-primary" href={`/admissions/${a.id}/securite`}>{fullName(a.patient)}</Link> <span className="text-muted">{a.patient!.file_number}</span></li>)}</ul>
          {missing.length === 0 && <p className="text-sm text-muted">Tous les patients hospitalisés depuis plus de 24 h sont évalués.</p>}
        </Card>
        <Card title={`Dispositifs à contrôler aujourd'hui (${devTodo.length}) · durée dépassée (${devOver.length})`}>
          <Table head={["Patient", "Dispositif", "Depuis", "État"]} empty="Rien à faire.">
            {[...devOver, ...devTodo.filter((x) => !devOver.some((o) => o.d.id === x.d.id))].map(({ a, d }) => (
              <tr key={d.id}><Td><Link className="text-primary" href={`/admissions/${a.id}/securite`}>{fullName(a.patient)}</Link></Td><Td className="text-sm">{DEVICE[d.kind].label}</Td>
                <Td className="text-sm">J{Math.floor((Date.now() - +new Date(d.inserted_at)) / 864e5)}</Td><Td>{devOver.some((o) => o.d.id === d.id) ? <Badge tone="danger">Durée dépassée</Badge> : <Badge tone="warn">Contrôle à faire</Badge>}</Td></tr>))}
          </Table>
        </Card>
        <Card title="Charge en soins et besoin en infirmiers" className="xl:col-span-2">
          <Table head={["Unité", "Patients", "Évalués aujourd'hui", "Heures de soins / 24 h", "Infirmiers nécessaires par équipe de 8 h"]} empty="Aucun patient hospitalisé.">
            {byWard.map((x) => <tr key={x.w.id} data-ward-load={x.w.name}><Td>{x.w.name}</Td><Td>{x.n}</Td><Td>{x.scored}</Td><Td>{x.hours}</Td><Td><b>{Math.max(1, Math.ceil(x.hours / 3 / 8 / 0.85))}</b></Td></tr>)}
          </Table>
          <p className="mt-2 text-xs text-muted">Classification en 4 niveaux (2,5 / 4 / 6 / 10 h de soins par 24 h) ; un patient non évalué compte au niveau 2. Calcul : heures ÷ 3 équipes ÷ 8 h ÷ 85 % de temps au lit.</p>
        </Card>
      </div>
    </>
  );
}
