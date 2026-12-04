import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { Bars, KpiTile, Live, LiveStrip } from "@/components/dashboard";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { EQ_LABEL, fmtv, monthLong, monthShort, projected, short, trend, type Kpi } from "@/lib/dashboards";

export const metadata = { title: "Tableau de bord du chef de service" };

type Pat = { admission_id: string; patient: string | null; lit: string | null; salle: string; jours: number; sortie_prevue: string | null; diagnostic: string | null; long: boolean };
type Svc = {
  service: { id: string; name: string; pole: string | null; kind: string; head: string | null; major: string | null; target_month: number | null; target_year: number | null; budget: number | null };
  voir_finances: boolean; voir_patients: boolean; dms_reference: number;
  live: Record<string, number>; patients: Pat[]; equipe: { nom: string; fonction: string | null; garde: string | null; debut: string; fin: string }[];
  equipements: { id: string; name: string; status: string; vital: boolean }[]; evenements: { id: string; number: string; category: string; severity: number; status: string; occurred_at: string }[];
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "comptable", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  let id = sp.id;
  if (!id) {
    const { data: mine } = await supabase.rpc("my_departments");
    const first = ((mine ?? []) as { id: string }[])[0];
    if (!first) redirect("/tableaux-de-bord");
    id = first.id;
  }
  const [{ data, error }, { data: ser }] = await Promise.all([supabase.rpc("service_dashboard", { p_dept: id }), supabase.rpc("dashboard_series", { p_months: 6, p_dept: id })]);
  if (error || !data) return (
    <>
      <PageHeader title="Tableau de bord du service" />
      <p className="text-danger" data-denied>{error?.message ?? "Service introuvable."}</p>
      <Link className="mt-3 inline-block text-sm text-primary" href="/tableaux-de-bord">← Tableaux de bord</Link>
    </>
  );
  const D = data as Svc, S = (ser ?? []) as Kpi[], cur = S[S.length - 1], prev = S[S.length - 2];
  const s = D.service, L = D.live;
  const occ = L.lits ? Math.round((100 * (L.lits - L.lits_libres - L.lits_nettoyage)) / L.lits) : null;
  const att = s.target_month && cur ? Math.round((100 * projected(cur, "facture")) / s.target_month) : null;
  const delta = (x: number | null, lowerBetter = false) => (x === null ? {} : { delta: `${x > 0 ? "▲" : x < 0 ? "▼" : "="} ${Math.abs(x)} %`, deltaGood: x === 0 ? null : lowerBetter ? x < 0 : x > 0 });
  const long = D.patients.filter((p) => p.long).length;

  return (
    <>
      <AutoRefresh seconds={120} />
      <PageHeader title={s.name} subtitle={`${s.pole ?? ""} · chef de service : ${s.head ?? "non désigné"} · major : ${s.major ?? "non désigné"}`}
        actions={<>{can(staff, ["admin", "direction"]) && <LinkButton variant="secondary" href="/tableaux-de-bord/direction-generale">Direction générale</LinkButton>}<LinkButton variant="secondary" href={`/services/${s.id}`}>Fiche du service</LinkButton><LinkButton variant="secondary" href="/tableaux-de-bord/contrats">Contrat d&apos;objectifs</LinkButton></>} />

      <h2 className="mb-2 text-sm font-semibold text-muted">Aujourd&apos;hui</h2>
      <LiveStrip>
        <Live label="Patients hospitalisés" value={L.hospitalises} hint={L.lits ? `${L.lits} lits` : "pas de lits"} />
        <Live label="Occupation" value={occ === null ? "—" : `${occ} %`} tone={occ !== null && occ > 95 ? "danger" : occ !== null && occ > 85 ? "warn" : "neutral"} hint={`${L.lits_libres} libre(s)`} href="/lits" />
        <Live label="Lits à préparer" value={L.lits_nettoyage} tone={L.lits_nettoyage ? "warn" : "neutral"} />
        <Live label="Entrées (24 h)" value={L.entrees_24h} />
        <Live label="Sorties prévues" value={L.sorties_prevues} hint="aujourd'hui ou dépassées" tone={L.sorties_prevues ? "warn" : "neutral"} />
        <Live label="Consultations du jour" value={L.consultations_jour} hint={`${L.consultations_attente} en attente`} href="/opd" />
        <Live label="Rendez-vous (7 j)" value={L.rdv_7j} href="/rendez-vous" />
      </LiveStrip>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-svc-kpis>
        <KpiTile id="consultations" label={`Consultations · ${monthLong(cur?.mois ?? "")}`} value={fmtv(cur?.consultations, "n")} {...delta(trend(cur, prev, "consultations"))} series={S.map((k) => k.consultations)} />
        <KpiTile id="admissions" label="Admissions du mois" value={fmtv(cur?.admissions, "n")} {...delta(trend(cur, prev, "admissions"))} series={S.map((k) => k.admissions)} />
        <KpiTile id="dms" label="Durée moyenne de séjour" value={fmtv(cur?.dms, "j")} {...delta(trend(cur, prev, "dms"), true)} series={S.map((k) => k.dms)}
          target={D.dms_reference ? `Moyenne du service sur 6 mois : ${D.dms_reference} j` : null} />
        {D.voir_finances ? (
          <KpiTile id="facture" label="Recettes du mois" value={short(cur?.facture ?? 0)} {...delta(trend(cur, prev, "facture"))} series={S.map((k) => k.facture)} attain={att}
            target={s.target_month ? `Objectif ${short(s.target_month)} / mois · projeté ${short(projected(cur, "facture"))}` : null} />
        ) : <KpiTile id="occupation" label="Taux d'occupation du mois" value={fmtv(cur?.taux_occupation, "pct")} series={S.map((k) => k.taux_occupation)} />}
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card title={`Patients hospitalisés (${D.patients.length})`} className="lg:col-span-2" actions={long ? <Badge tone="warn">{long} séjour(s) long(s)</Badge> : undefined}>
          {D.patients.length === 0 ? <p className="text-sm text-muted">Aucun patient hospitalisé dans le service.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-patients>
                <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-semibold">{D.voir_patients ? "Patient" : "Séjour"}</th><th className="font-semibold">Lit</th><th className="text-right font-semibold">Jours</th><th className="pl-3 font-semibold">Sortie prévue</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {D.patients.map((p) => {
                    const late = p.sortie_prevue && p.sortie_prevue <= new Date().toISOString().slice(0, 10);
                    return (
                      <tr key={p.admission_id} className={p.long ? "bg-warn-soft/40" : ""}>
                        <td className="py-1.5">{D.voir_patients ? <Link className="font-medium hover:underline" href={`/admissions/${p.admission_id}`}>{p.patient}</Link> : <span className="text-muted">Séjour en cours</span>}
                          {p.diagnostic && <div className="max-w-xs truncate text-xs text-muted">{p.diagnostic}</div>}</td>
                        <td className="text-xs">{p.salle}{p.lit ? ` · ${p.lit}` : ""}</td>
                        <td className={`text-right tabular-nums ${p.long ? "font-semibold text-warn" : ""}`}>{p.jours}</td>
                        <td className={`pl-3 text-xs ${late ? "font-semibold text-warn" : "text-muted"}`}>{p.sortie_prevue ? dateFr(p.sortie_prevue) : "non renseignée"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted">Séjour long : plus d&apos;une fois et demie la durée moyenne du service (au moins 7 jours).</p>
            </div>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="Équipe en poste et à venir (12 h)">
            {D.equipe.length === 0 ? <p className="text-sm text-muted">Aucune garde planifiée. <Link className="text-primary" href="/rh/planning">Ouvrir le planning</Link></p> : (
              <ul className="space-y-1.5 text-sm" data-team>{D.equipe.map((e, i) => (
                <li key={i} className="flex justify-between gap-2"><span>{e.nom}<span className="block text-xs text-muted">{e.fonction ?? ""}</span></span><span className="whitespace-nowrap text-xs text-muted">{e.garde ?? ""} {e.debut}–{e.fin}</span></li>))}</ul>
            )}
          </Card>
          <Card title="Équipements indisponibles">
            {D.equipements.length === 0 ? <p className="text-sm text-ok">Tous les équipements du service sont disponibles.</p> : (
              <ul className="space-y-1.5 text-sm">{D.equipements.map((e) => <li key={e.id} className="flex justify-between gap-2"><span>{e.name}{e.vital && <span className="ml-1 text-xs font-semibold text-danger">vital</span>}</span><span className="text-xs text-muted">{EQ_LABEL[e.status] ?? e.status}</span></li>)}</ul>
            )}
          </Card>
          <Card title="Événements indésirables ouverts">
            {D.evenements.length === 0 ? <p className="text-sm text-ok">Aucun événement en cours de traitement.</p> : (
              <ul className="space-y-1.5 text-sm">{D.evenements.map((e) => <li key={e.id} className="flex justify-between gap-2"><Link className="hover:underline" href={`/qualite/evenements/${e.id}`}>{e.number} · {e.category}</Link><span className={`text-xs ${e.severity >= 4 ? "font-semibold text-danger" : "text-muted"}`}>gravité {e.severity} · {dateTimeFr(e.occurred_at).slice(0, 10)}</span></li>)}</ul>
            )}
          </Card>
        </div>
      </div>

      <Card title="Activité sur 6 mois">
        <Bars title="Consultations et admissions du service par mois" labels={S.map((k) => monthShort(k.mois))} format={(n) => Math.round(n).toLocaleString("fr-FR")}
          series={[{ name: "Consultations", color: "var(--color-primary)", values: S.map((k) => k.consultations) }, { name: "Admissions", color: "var(--color-accent)", values: S.map((k) => k.admissions) }]} />
        <div className="mt-3 grid gap-2 text-sm sm:grid-cols-4">
          <div><span className="text-muted">Journées ce mois</span><div className="font-semibold tabular-nums">{cur?.journees ?? 0}</div></div>
          <div><span className="text-muted">Sorties ce mois</span><div className="font-semibold tabular-nums">{cur?.sorties ?? 0}</div></div>
          <div><span className="text-muted">Décès ce mois</span><div className="font-semibold tabular-nums">{cur?.deces ?? 0}</div></div>
          <div><span className="text-muted">Infections associées aux soins</span><div className="font-semibold tabular-nums">{cur?.ias ?? 0}</div></div>
        </div>
      </Card>
    </>
  );
}
