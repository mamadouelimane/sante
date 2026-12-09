import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { commandSnapshot } from "@/lib/command-center";
import { saveCommandSettings } from "./actions";

export const metadata = { title: "Centre de commande" };
export const dynamic = "force-dynamic";

function Tile({ label, value, hint, tone, k }: { label: string; value: string | number; hint?: string; tone?: "danger" | "warn"; k: string }) {
  return (
    <div className={`rounded-xl border p-4 ${tone === "danger" ? "border-danger bg-danger-soft/40" : tone === "warn" ? "border-warning" : "border-line bg-surface"}`} data-tile={k}>
      <div className="text-sm text-muted">{label}</div><div className="text-3xl font-bold tabular-nums">{value}</div>{hint && <div className="text-xs text-muted">{hint}</div>}
    </div>);
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const c = await commandSnapshot(supabase);
  const scenarioCount = (value: string | undefined, maximum: number) => {
    const count = Number(value ?? 0);
    return Number.isSafeInteger(count) ? Math.min(maximum, Math.max(0, count)) : 0;
  };
  const expected = c.flow.dueToday + c.flow.overdue;
  const closedBeds = scenarioCount(sp.lits, c.beds.free);
  const delayedDischarges = scenarioCount(sp.sorties, expected);
  const extraAdmissions = scenarioCount(sp.admissions, 10000);
  const scenario = c.beds.projected - closedBeds - delayedDischarges - extraAdmissions;
  const t = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Centre de commande" subtitle={`Flux de patients en temps réel · mis à jour à ${t}, actualisation chaque minute`} actions={<Link href="/pilotage" className="text-sm text-primary">← Pilotage</Link>} />
      {sp.ok && <Notice tone="ok">Seuils enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Tile k="occupation" label="Occupation des lits" value={`${c.beds.rate} %`} hint={`${c.beds.occ} occupés sur ${c.beds.usable}`} tone={c.beds.rate >= c.settings.occupancy_alert ? (c.beds.rate >= 100 ? "danger" : "warn") : undefined} />
        <Tile k="libres" label="Lits libres maintenant" value={c.beds.free} hint={`capacité estimée à 24 h : ${c.beds.projected}`} tone={c.beds.projected < 0 ? "danger" : undefined} />
        <Tile k="urgences" label="Patients aux urgences" value={c.er.present} hint={`${c.er.waiting} en attente · ${c.er.critical} tri 1–2`} tone={c.er.longest >= c.settings.er_wait_alert_min ? "warn" : undefined} />
        <Tile k="attente-lit" label="En attente d'un lit" value={c.requests.length + c.er.boarding} hint={`${c.requests.length} demande(s) · ${c.er.boarding} aux urgences`} tone={c.requests.some((r) => r.min >= c.settings.bed_request_alert_min) ? "warn" : undefined} />
        <Tile k="sorties" label="Sorties prévues aujourd'hui" value={c.flow.dueToday} hint={`${c.flow.overdue} en retard · ${c.flow.dueTomorrow} demain`} tone={c.flow.overdue ? "warn" : undefined} />
        <Tile k="risque" label="Patients à risque" value={c.risks.patients} hint={`${c.risks.urgent} avec NEWS2 élevé`} tone={c.risks.urgent ? "danger" : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Simuler la capacité en lits à 24 h">
            <form className="grid gap-3 sm:grid-cols-2">
              <Field label="Lits libres rendus indisponibles"><Input name="lits" type="number" min={0} max={c.beds.free} defaultValue={closedBeds} /></Field>
              <Field label="Sorties prévues reportées"><Input name="sorties" type="number" min={0} max={expected} defaultValue={delayedDischarges} /></Field>
              <Field label="Admissions supplémentaires"><Input name="admissions" type="number" min={0} max={10000} defaultValue={extraAdmissions} /></Field>
              <div className="self-end"><Submit variant="secondary">Calculer</Submit></div>
            </form>
            <dl className="mt-4 grid gap-2 sm:grid-cols-2">
              <div><dt>Projection de référence</dt><dd className="text-2xl font-bold">{c.beds.projected}</dd></div>
              <div><dt>Projection du scénario</dt><dd className="text-2xl font-bold">{scenario}</dd></div>
            </dl>
            <p className="mt-2 text-sm text-muted">Un solde négatif indique un déficit estimé de lits. La simulation est calculée à partir des données du centre de commande et reste sans effet sur les dossiers.</p>
          </Card>
          <Card title="Lits par service">
            <table className="w-full text-sm" data-wards>
              <thead className="text-left text-muted"><tr><th className="py-1">Service</th><th>Occupation</th><th>Libres</th><th>Nettoyage</th><th>Sorties prévues</th><th>Demandes</th></tr></thead>
              <tbody>{c.wards.map((w) => (
                <tr key={w.id} className="border-t border-line" data-ward={w.name}>
                  <td className="py-1.5 font-semibold">{w.name}</td>
                  <td><div className="flex items-center gap-2"><div className="h-2 w-24 rounded bg-line"><div className={`h-2 rounded ${w.rate >= c.settings.occupancy_alert ? "bg-danger" : "bg-primary"}`} style={{ width: `${Math.min(100, w.rate)}%` }} /></div><span className="tabular-nums">{w.rate} %</span></div></td>
                  <td className="tabular-nums">{w.free}</td><td className="tabular-nums">{w.cleaning}</td><td className="tabular-nums">{w.outToday}</td><td className="tabular-nums">{w.waiting}</td>
                </tr>))}</tbody>
            </table>
          </Card>
          <div className="grid gap-6 md:grid-cols-3">
            <Card title="Mouvements du jour"><p className="text-sm">{c.flow.inToday} admission(s)<br />{c.flow.outToday} sortie(s)</p></Card>
            <Card title="Bloc opératoire"><p className="text-sm">{c.bloc.total} intervention(s) prévues<br />{c.bloc.running} en cours · {c.bloc.done} terminée(s)<br />{c.bloc.urgent} urgente(s)</p></Card>
            <Card title="Garde et transports"><p className="text-sm">{c.duty} soignant(s) de garde en ce moment<br />{c.calls.length} intervention(s) SAMU en cours</p><Link href="/garde" className="text-xs text-primary">Qui est de garde</Link></Card>
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <Card title={`Alertes (${c.alerts.length})`}>
            {c.alerts.length === 0 ? <p className="text-sm text-muted" data-no-alert>Aucune alerte : le flux est maîtrisé.</p> : (
              <ul className="flex flex-col gap-2" data-alerts>{c.alerts.map((a, i) => (
                <li key={i} className={`rounded-lg border-l-4 p-2 text-sm ${a.level === "danger" ? "border-danger bg-danger-soft/40" : "border-warning bg-warning/10"}`} data-alert={a.level}>
                  <Link href={a.href} className="hover:underline">{a.text}</Link></li>))}</ul>)}
          </Card>
          {can(staff, ["admin", "direction"]) && (
            <Card title="Seuils d'alerte">
              <form action={saveCommandSettings} className="grid gap-3">
                <Field label="Occupation d'un service (%)"><Input name="occ" type="number" min={50} max={100} defaultValue={c.settings.occupancy_alert} /></Field>
                <Field label="Attente aux urgences (minutes)"><Input name="er" type="number" min={10} max={600} defaultValue={c.settings.er_wait_alert_min} /></Field>
                <Field label="Demande de lit en attente (minutes)"><Input name="bed" type="number" min={10} max={1440} defaultValue={c.settings.bed_request_alert_min} /></Field>
                <Submit variant="secondary">Enregistrer</Submit>
              </form>
            </Card>)}
        </div>
      </div>
    </>
  );
}
