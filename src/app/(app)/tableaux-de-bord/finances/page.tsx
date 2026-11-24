import Link from "next/link";
import { Card, LinkButton, PageHeader } from "@/components/ui";
import { Bars, KpiTile, Live, LiveStrip, Stack } from "@/components/dashboard";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { METHOD_LABEL, attainment, fmtv, monthLong, monthShort, projected, short, type Kpi } from "@/lib/dashboards";

export const metadata = { title: "Tableau de bord du directeur administratif et financier" };

type Aging = { b0: number; b30: number; b60: number; b90: number; total: number; factures: number };
type Payer = Aging & { payer_id: string; payer: string; kind: string; delay_days: number | null; hors_delai: number };
type Delay = { payer: string; delay_days: number | null; jours: number | null; regles: number; en_attente: number; montant_en_attente: number; taux_paiement: number | null };
type Dep = { id: string; name: string; pole: string; billed: number; collected: number; payer_part: number; maintenance: number; depenses: number; target_month: number | null; ytd: number; target_ytd: number | null; budget: number | null };
type Daf = {
  mois: string; methodes: Record<string, number>; organismes: Payer[]; patients: Aging; delais: Delay[]; services: Dep[]; objectifs: Record<string, number>;
  caisse: { encaisse_jour: number; mobile_jour: number; caisses_ouvertes: number; ecarts_30j: number; sessions_ecart_30j: number };
  rejets_mois: number; factures_rejetees_mois: number; gratuites_mois: number; a_facturer_organismes: number; accords_en_attente: number; fournisseurs_a_payer: number; fournisseurs_echus: number;
};
const AGE = [{ k: "b0", label: "0 à 30 jours", color: "var(--color-ok)" }, { k: "b30", label: "31 à 60 jours", color: "var(--color-info)" },
  { k: "b60", label: "61 à 90 jours", color: "var(--color-warn)" }, { k: "b90", label: "Plus de 90 jours", color: "var(--color-danger)" }] as const;
const MCOL: Record<string, string> = { especes: "#6b7f75", wave: "#1d9bf0", orange_money: "#f08a1d", carte: "#4b5bd6", assurance: "#9aa6a0", autre: "#c2c9c5", caution: "#b28bd0", avoir: "#d9c27a" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction", "comptable"]);
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois! : new Date().toISOString().slice(0, 7);
  const supabase = await createClient();
  const [{ data, error }, { data: ser }] = await Promise.all([supabase.rpc("daf_dashboard", { p_month: `${month}-01` }), supabase.rpc("dashboard_series", { p_months: 12 })]);
  if (error || !data) return <p className="text-danger">{error?.message ?? "Tableau de bord indisponible."}</p>;
  const D = data as Daf, S = (ser ?? []) as Kpi[];
  const k = S.find((x) => x.mois.slice(0, 7) === month) ?? S[S.length - 1], i = S.indexOf(k), p = i > 0 ? S[i - 1] : null;
  const enc = (x: Kpi | null) => (x ? x.encaisse + x.regle_organismes : 0);
  const encP = (x: Kpi | null) => (x ? projected(x, "encaisse") + projected(x, "regle_organismes") : 0);
  const pct = (a: number, b: number) => (b ? Math.round((100 * (a - b)) / Math.abs(b)) : null);
  const delta = (a: number | null, good: (d: number) => boolean) => (a === null ? {} : { delta: `${a > 0 ? "▲" : a < 0 ? "▼" : "="} ${Math.abs(a)} %`, deltaGood: a === 0 ? null : good(a) });
  const methods = Object.entries(D.methodes).sort((a, b) => b[1] - a[1]);
  const mTotal = methods.reduce((s, [, v]) => s + Number(v), 0);
  const mobile = Number(D.methodes.wave ?? 0) + Number(D.methodes.orange_money ?? 0);
  const orgs = D.organismes.reduce((s, o) => ({ b0: s.b0 + +o.b0, b30: s.b30 + +o.b30, b60: s.b60 + +o.b60, b90: s.b90 + +o.b90, total: s.total + +o.total }), { b0: 0, b30: 0, b60: 0, b90: 0, total: 0 });
  const result = k ? k.facture - k.depenses - (k.masse_salariale ?? 0) : 0;
  const t = D.objectifs;

  return (
    <>
      <PageHeader title="Tableau de bord du directeur administratif et financier" subtitle={`${monthLong(month)} · montants en FCFA`}
        actions={<><LinkButton variant="secondary" href="/comptabilite/tresorerie">Trésorerie</LinkButton><LinkButton variant="secondary" href="/comptabilite/recouvrement">Recouvrement</LinkButton><LinkButton variant="secondary" href="/comptabilite/couts">Coût des séjours</LinkButton></>} />
      <form className="mb-6 flex items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={month} className="rounded-lg border border-line px-3 py-2" /></label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button>
      </form>

      <h2 className="mb-2 text-sm font-semibold text-muted">Aujourd&apos;hui</h2>
      <LiveStrip>
        <Live label="Encaissé aujourd'hui" value={short(D.caisse.encaisse_jour)} href="/caisse" />
        <Live label="dont paiement mobile" value={short(D.caisse.mobile_jour)} />
        <Live label="Caisses ouvertes" value={D.caisse.caisses_ouvertes} href="/caisse" />
        <Live label="Écarts de caisse (30 j)" value={short(D.caisse.ecarts_30j)} hint={`${D.caisse.sessions_ecart_30j} session(s)`} tone={D.caisse.ecarts_30j ? "warn" : "ok"} />
        <Live label="À mettre en bordereau" value={short(D.a_facturer_organismes)} tone={D.a_facturer_organismes ? "warn" : "neutral"} href="/tiers-payant" />
        <Live label="Accords préalables en attente" value={D.accords_en_attente} href="/tiers-payant/accords" />
        <Live label="Fournisseurs échus" value={short(D.fournisseurs_echus)} hint={`sur ${short(D.fournisseurs_a_payer)}`} tone={D.fournisseurs_echus ? "danger" : "ok"} href="/comptabilite/depenses" />
      </LiveStrip>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-daf-kpis>
        <KpiTile id="facture" label="Chiffre d'affaires facturé" value={short(k?.facture ?? 0)} {...delta(p ? pct(projected(k, "facture"), p.facture) : null, (d) => d > 0)}
          series={S.map((x) => x.facture)} attain={attainment(k ? projected(k, "facture") : null, t.facture)} target={t.facture ? `Objectif ${short(t.facture)} / mois` : null} />
        <KpiTile id="encaisse" label="Encaissé (patients et organismes)" value={short(enc(k))} {...delta(p ? pct(encP(k), enc(p)) : null, (d) => d > 0)} series={S.map(enc)} />
        <KpiTile id="recouvrement" label="Taux de recouvrement" value={fmtv(k?.taux_recouvrement, "pct")} series={S.map((x) => x.taux_recouvrement)}
          attain={attainment(k?.taux_recouvrement, t.taux_recouvrement)} target={t.taux_recouvrement ? `Objectif ${t.taux_recouvrement} %` : null} />
        <KpiTile id="resultat" label="Résultat d'exploitation simplifié" value={short(result)} series={S.map((x) => x.facture - x.depenses - (x.masse_salariale ?? 0))}
          target={k?.masse_salariale ? null : "Paie du mois non encore clôturée"} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card title="Facturé, encaissé et dépenses sur 12 mois" className="lg:col-span-2">
          <Bars title="Facturé, encaissé et dépenses par mois" labels={S.map((x) => monthShort(x.mois))} format={(n) => short(n).replace(" FCFA", "")}
            series={[{ name: "Facturé", color: "var(--color-primary)", values: S.map((x) => x.facture) }, { name: "Encaissé", color: "var(--color-ok)", values: S.map(enc) },
              { name: "Dépenses et salaires", color: "var(--color-accent)", values: S.map((x) => x.depenses + (x.masse_salariale ?? 0)) }]} />
        </Card>
        <Card title="Encaissements par mode de paiement">
          <Stack parts={methods.map(([m, v]) => ({ label: METHOD_LABEL[m] ?? m, value: Number(v), color: MCOL[m] ?? "#999" }))} />
          <ul className="mt-4 space-y-1.5 text-sm" data-methods>
            {methods.length === 0 && <li className="text-muted">Aucun encaissement ce mois.</li>}
            {methods.map(([m, v]) => (
              <li key={m} className="flex items-center justify-between gap-2"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: MCOL[m] ?? "#999" }} />{METHOD_LABEL[m] ?? m}</span>
                <span className="tabular-nums">{short(Number(v))} <span className="text-xs text-muted">{mTotal ? Math.round((100 * Number(v)) / mTotal) : 0} %</span></span></li>
            ))}
          </ul>
          {mTotal > 0 && <p className="mt-3 text-xs text-muted">Paiement mobile (Wave et Orange Money) : {Math.round((100 * mobile) / mTotal)} % des encaissements.</p>}
        </Card>
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Créances des organismes par ancienneté" actions={<span className="text-sm font-semibold tabular-nums">{short(orgs.total)}</span>}>
          <Stack parts={AGE.map((a) => ({ label: a.label, value: orgs[a.k], color: a.color }))} />
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted">{AGE.map((a) => <span key={a.k} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: a.color }} />{a.label} : {short(orgs[a.k])}</span>)}</div>
          <table className="mt-4 w-full text-sm" data-aging>
            <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-semibold">Organisme</th><th className="text-right font-semibold">Dû</th><th className="text-right font-semibold">Hors délai</th><th className="w-28 pl-3 font-semibold">Ancienneté</th></tr></thead>
            <tbody className="divide-y divide-line">
              {D.organismes.length === 0 && <tr><td colSpan={4} className="py-4 text-center text-muted">Aucune créance sur les organismes.</td></tr>}
              {D.organismes.slice(0, 10).map((o) => (
                <tr key={o.payer_id} data-payer={o.payer}>
                  <td className="py-1.5"><Link className="hover:underline" href="/tiers-payant">{o.payer}</Link><div className="text-xs text-muted">{o.factures} facture(s) · délai contractuel {o.delay_days ?? 60} j</div></td>
                  <td className="text-right tabular-nums">{short(o.total)}</td>
                  <td className={`text-right tabular-nums ${o.hors_delai ? "font-semibold text-danger" : "text-muted"}`}>{short(o.hors_delai)}</td>
                  <td className="pl-3"><Stack parts={AGE.map((a) => ({ label: a.label, value: Number(o[a.k]), color: a.color }))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="Créances des patients par ancienneté" actions={<span className="text-sm font-semibold tabular-nums">{short(D.patients.total)}</span>}>
            <Stack parts={AGE.map((a) => ({ label: a.label, value: Number(D.patients[a.k]), color: a.color }))} />
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">{AGE.map((a) => <div key={a.k} className="flex justify-between"><span className="text-muted">{a.label}</span><span className="tabular-nums">{short(Number(D.patients[a.k]))}</span></div>)}</div>
            <p className="mt-2 text-xs text-muted">{D.patients.factures} facture(s) avec un reste à payer par le patient.</p>
          </Card>
          <Card title="Organismes : délais réels et rejets">
            <dl className="mb-3 grid grid-cols-2 gap-3 text-sm">
              <div><dt className="text-muted">Rejeté ce mois</dt><dd className={`font-semibold tabular-nums ${D.rejets_mois ? "text-danger" : ""}`}>{short(D.rejets_mois)} <span className="text-xs font-normal text-muted">({D.factures_rejetees_mois} facture(s))</span></dd></div>
              <div><dt className="text-muted">Gratuités de l&apos;État ce mois</dt><dd className="font-semibold tabular-nums">{short(D.gratuites_mois)}</dd></div>
            </dl>
            {D.delais.length === 0 ? <p className="text-sm text-muted">Aucun bordereau envoyé sur les 12 derniers mois.</p> : (
              <table className="w-full text-sm" data-delays>
                <thead className="text-left text-xs text-muted"><tr><th className="py-1 font-semibold">Organisme</th><th className="text-right font-semibold">Délai réel</th><th className="text-right font-semibold">Payé</th><th className="text-right font-semibold">En attente</th></tr></thead>
                <tbody className="divide-y divide-line">{D.delais.map((x) => (
                  <tr key={x.payer}><td className="py-1.5">{x.payer}</td>
                    <td className={`text-right tabular-nums ${x.jours !== null && x.jours > (x.delay_days ?? 60) ? "font-semibold text-danger" : ""}`}>{x.jours === null ? "—" : `${x.jours} j`}<span className="text-xs text-muted"> / {x.delay_days ?? 60}</span></td>
                    <td className="text-right tabular-nums">{fmtv(x.taux_paiement, "pct")}</td>
                    <td className="text-right tabular-nums">{x.en_attente ? `${x.en_attente} · ${short(x.montant_en_attente)}` : "—"}</td></tr>))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>

      <Card title="Recettes et dépenses par service">
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-dep-fin>
            <thead className="border-b border-line text-left text-xs text-muted">
              <tr><th className="py-2 pr-3 font-semibold">Service</th><th className="px-3 text-right font-semibold">Facturé</th><th className="px-3 text-right font-semibold">dont organismes</th>
                <th className="px-3 text-right font-semibold">Encaissé</th><th className="px-3 text-right font-semibold">Dépenses</th><th className="px-3 text-right font-semibold">Depuis janvier</th><th className="w-40 px-3 font-semibold">Objectif à date</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {D.services.filter((s) => s.billed || s.ytd || s.depenses).map((s) => {
                const a = s.target_ytd ? Math.round((100 * s.ytd) / s.target_ytd) : null;
                return (
                  <tr key={s.id} data-dep={s.name}>
                    <td className="py-2 pr-3"><Link className="font-medium hover:underline" href={`/tableaux-de-bord/service?id=${s.id}`}>{s.name}</Link><div className="text-xs text-muted">{s.pole}</div></td>
                    <td className="px-3 text-right tabular-nums">{short(s.billed)}</td>
                    <td className="px-3 text-right tabular-nums text-muted">{short(s.payer_part)}</td>
                    <td className="px-3 text-right tabular-nums">{short(s.collected)}</td>
                    <td className="px-3 text-right tabular-nums">{short(s.depenses + s.maintenance)}</td>
                    <td className="px-3 text-right tabular-nums">{short(s.ytd)}</td>
                    <td className="px-3">{a === null ? <span className="text-xs text-muted">non fixé</span> : (
                      <div><div className="h-1.5 overflow-hidden rounded-full bg-bg"><div className={`h-full ${a >= 100 ? "bg-ok" : a >= 85 ? "bg-warn" : "bg-danger"}`} style={{ width: `${Math.min(100, a)}%` }} /></div><div className="mt-0.5 text-xs text-muted">{a} % de {short(s.target_ytd!)}</div></div>)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
