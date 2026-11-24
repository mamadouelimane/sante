import Link from "next/link";
import { Card, LinkButton, PageHeader } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { Bars, KpiTile, Live, LiveStrip } from "@/components/dashboard";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { alerts, type Report } from "@/lib/management";
import { INDICATORS, attainment, fmtv, monthLong, monthShort, projected, short, trend, type Kpi } from "@/lib/dashboards";

export const metadata = { title: "Tableau de bord du directeur général" };

type Svc = { id: string; name: string; pole: string; head: string | null; target_month: number | null; kpi: Kpi };
type Dg = { live: Record<string, number>; services: Svc[]; objectifs: Record<string, number>; effectif: number };

export default async function Page() {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const month = new Date().toISOString().slice(0, 7);
  const [{ data: dg, error }, { data: ser }, { data: rep }] = await Promise.all([
    supabase.rpc("dg_dashboard"), supabase.rpc("dashboard_series", { p_months: 12 }), supabase.rpc("management_report", { p_month: `${month}-01` }),
  ]);
  if (error || !dg) return <p className="text-danger">{error?.message ?? "Tableau de bord indisponible."}</p>;
  const D = dg as Dg, S = (ser ?? []) as Kpi[], cur = S[S.length - 1], prev = S[S.length - 2];
  const L = D.live, al = rep ? alerts(rep as Report) : [];
  const occ = L.lits ? Math.round((100 * (L.lits - L.lits_libres)) / L.lits) : 0;
  // classement : les services en difficulté d'abord (occupation extrême, recettes sous l'objectif, événements graves)
  const svc = D.services.map((s) => {
    const k = s.kpi, att = s.target_month ? Math.round((100 * projected(k, "facture")) / s.target_month) : null;
    const flags = [k.taux_occupation !== null && k.taux_occupation > 95 ? "saturé" : null, k.lits > 0 && k.taux_occupation !== null && k.taux_occupation < 50 ? "sous-occupé" : null,
      att !== null && att < 85 ? "recettes sous l'objectif" : null, k.graves > 0 ? "événement grave" : null].filter(Boolean) as string[];
    return { ...s, att, flags };
  }).filter((s) => s.kpi.consultations || s.kpi.admissions || s.kpi.facture || s.kpi.lits).sort((a, b) => b.flags.length - a.flags.length || b.kpi.facture - a.kpi.facture);

  return (
    <>
      <AutoRefresh seconds={120} />
      <PageHeader title="Tableau de bord du directeur général" subtitle={`${monthLong(month)} · mis à jour toutes les 2 minutes`}
        actions={<><LinkButton variant="secondary" href="/tableaux-de-bord/finances">Finances</LinkButton><LinkButton variant="secondary" href="/tableaux-de-bord/objectifs">Objectifs</LinkButton><LinkButton href={`/pilotage/rapport?mois=${month}`}>Rapport mensuel</LinkButton></>} />

      <h2 className="mb-2 text-sm font-semibold text-muted">En ce moment</h2>
      <LiveStrip>
        <Live label="Patients hospitalisés" value={L.hospitalises} href="/admissions" />
        <Live label="Lits occupés" value={`${occ} %`} hint={`${L.lits_libres} libres`} tone={occ > 95 ? "danger" : occ > 85 ? "warn" : "neutral"} href="/lits" />
        <Live label="Aux urgences" value={L.urgences_presentes} hint={`${L.urgences_attente} en attente`} tone={L.urgences_graves ? "warn" : "neutral"} href="/urgences" />
        <Live label="Consultations du jour" value={L.consultations_jour} href="/opd" />
        <Live label="Interventions du jour" value={L.interventions_jour} href="/bloc" />
        <Live label="Encaissé aujourd'hui" value={short(L.encaisse_jour)} href="/caisse" />
        <Live label="Décès (24 h)" value={L.deces_24h} tone={L.deces_24h ? "warn" : "neutral"} />
      </LiveStrip>

      {al.length > 0 && (
        <Card title="À traiter par la direction" className="mb-6">
          <ul className="grid gap-2 sm:grid-cols-2" data-alerts={al.length}>
            {al.map((a) => <li key={a.text} className="flex items-center gap-2 text-sm"><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${a.level === "danger" ? "bg-danger" : "bg-warn"}`} /><Link className="hover:underline" href={a.href}>{a.text}</Link></li>)}
          </ul>
        </Card>
      )}

      <h2 className="mb-2 text-sm font-semibold text-muted">Le mois face aux objectifs (projection à fin de mois pour les volumes)</h2>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-dg-kpis>
        {INDICATORS.map((ind) => {
          const v = cur?.[ind.key] as number | null, p = prev?.[ind.key] as number | null, t = D.objectifs[ind.key];
          const proj = cur ? projected(cur, ind.key) : null;
          const d = trend(cur, prev, ind.key); void p;
          return (
            <KpiTile key={ind.key} id={ind.key} label={ind.label} value={fmtv(v, ind.fmt)}
              delta={d === null ? null : `${d > 0 ? "▲" : d < 0 ? "▼" : "="} ${Math.abs(d)} % vs ${monthShort(prev!.mois)}`} deltaGood={d === null || d === 0 ? null : ind.lowerIsBetter ? d < 0 : d > 0}
              series={S.map((k) => k[ind.key] as number | null)} attain={attainment(proj, t, ind.lowerIsBetter)}
              target={t ? `${ind.lowerIsBetter ? "Plafond" : "Objectif"} ${fmtv(t, ind.fmt)}${proj !== v ? ` · projeté ${fmtv(proj, ind.fmt)}` : ""}` : null} />
          );
        })}
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Activité sur 12 mois">
          <Bars title="Consultations et admissions par mois" labels={S.map((k) => monthShort(k.mois))} format={(n) => Math.round(n).toLocaleString("fr-FR")}
            series={[{ name: "Consultations", color: "var(--color-primary)", values: S.map((k) => k.consultations) }, { name: "Admissions", color: "var(--color-accent)", values: S.map((k) => k.admissions) }]} />
        </Card>
        <Card title="Facturé et encaissé sur 12 mois">
          <Bars title="Chiffre d'affaires facturé et encaissements par mois" labels={S.map((k) => monthShort(k.mois))} format={(n) => short(n).replace(" FCFA", "")}
            series={[{ name: "Facturé", color: "var(--color-primary)", values: S.map((k) => k.facture) }, { name: "Encaissé (patients et organismes)", color: "var(--color-ok)", values: S.map((k) => k.encaisse + k.regle_organismes) }]} />
        </Card>
      </div>

      <Card title="Les services ce mois-ci" actions={<span className="text-xs text-muted">Les services qui demandent votre attention apparaissent en premier</span>} className="mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-ranking>
            <thead className="border-b border-line text-left text-xs text-muted">
              <tr><th className="py-2 pr-3 font-semibold">Service</th><th className="px-3 text-right font-semibold">Consultations</th><th className="px-3 text-right font-semibold">Admissions</th>
                <th className="px-3 text-right font-semibold">Occupation</th><th className="px-3 text-right font-semibold">Séjour moyen</th><th className="px-3 text-right font-semibold">Facturé</th>
                <th className="px-3 text-right font-semibold">Objectif</th><th className="px-3 font-semibold">À regarder</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {svc.map((s) => (
                <tr key={s.id} data-svc={s.name}>
                  <td className="py-2 pr-3"><Link className="font-medium hover:underline" href={`/tableaux-de-bord/service?id=${s.id}`}>{s.name}</Link><div className="text-xs text-muted">{s.pole}{s.head ? ` · ${s.head}` : ""}</div></td>
                  <td className="px-3 text-right tabular-nums">{s.kpi.consultations}</td>
                  <td className="px-3 text-right tabular-nums">{s.kpi.admissions}</td>
                  <td className={`px-3 text-right tabular-nums ${s.flags.includes("saturé") ? "font-semibold text-danger" : s.flags.includes("sous-occupé") ? "text-warn" : ""}`}>{s.kpi.lits ? fmtv(s.kpi.taux_occupation, "pct") : "—"}</td>
                  <td className="px-3 text-right tabular-nums">{fmtv(s.kpi.dms, "j")}</td>
                  <td className="px-3 text-right tabular-nums">{short(s.kpi.facture)}</td>
                  <td className={`px-3 text-right tabular-nums ${s.att === null ? "text-muted" : s.att >= 100 ? "text-ok" : s.att >= 85 ? "text-warn" : "font-semibold text-danger"}`}>{s.att === null ? "—" : `${s.att} %`}</td>
                  <td className="px-3 text-xs">{s.flags.length ? <span className="text-danger">{s.flags.join(", ")}</span> : <span className="text-ok">RAS</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted">Objectif : recettes projetées à fin de mois rapportées au douzième de l&apos;objectif annuel du service.</p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Qualité et sécurité">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt>Événements indésirables ce mois</dt><dd className="font-semibold tabular-nums">{cur?.evenements ?? 0}</dd></div>
            <div className="flex justify-between"><dt>dont graves</dt><dd className={`font-semibold tabular-nums ${cur?.graves ? "text-danger" : ""}`}>{cur?.graves ?? 0}</dd></div>
            <div className="flex justify-between"><dt>Infections associées aux soins</dt><dd className="font-semibold tabular-nums">{cur?.ias ?? 0}</dd></div>
            <div className="flex justify-between"><dt>Mortalité hospitalière</dt><dd className="font-semibold tabular-nums">{fmtv(cur?.mortalite, "pct")}</dd></div>
          </dl>
        </Card>
        <Card title="Plateau technique et stocks">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt>Équipements vitaux indisponibles</dt><dd className={`font-semibold tabular-nums ${L.vitaux_en_panne ? "text-danger" : ""}`}>{L.vitaux_en_panne}</dd></div>
            <div className="flex justify-between"><dt>Médicaments en rupture</dt><dd className={`font-semibold tabular-nums ${L.ruptures ? "text-danger" : ""}`}>{L.ruptures}</dd></div>
            <div className="flex justify-between"><dt>Urgences graves présentes (tri 1-2)</dt><dd className="font-semibold tabular-nums">{L.urgences_graves}</dd></div>
            <div className="flex justify-between"><dt>Accouchements (24 h)</dt><dd className="font-semibold tabular-nums">{L.accouchements_24h}</dd></div>
          </dl>
        </Card>
        <Card title="Ressources et charges">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt>Effectif actif</dt><dd className="font-semibold tabular-nums">{D.effectif}</dd></div>
            <div className="flex justify-between"><dt>Masse salariale du mois</dt><dd className="font-semibold tabular-nums">{cur?.masse_salariale ? short(cur.masse_salariale) : "paie non clôturée"}</dd></div>
            <div className="flex justify-between"><dt>Dépenses fournisseurs du mois</dt><dd className="font-semibold tabular-nums">{short(cur?.depenses ?? 0)}</dd></div>
            <div className="flex justify-between"><dt>Journées d&apos;hospitalisation</dt><dd className="font-semibold tabular-nums">{cur?.journees ?? 0}</dd></div>
          </dl>
        </Card>
      </div>
    </>
  );
}
