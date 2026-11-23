import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { saveSettings } from "./actions";

export const metadata = { title: "Prévisions" };
export const dynamic = "force-dynamic";
const VUES = [["affluence", "Affluence"], ["stocks", "Ruptures de stock"], ["epidemies", "Signaux épidémiques"]] as const;
const DOW = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const LEVEL: Record<string, { label: string; tone: "danger" | "warn" | "info" | "ok" }> = {
  rupture: { label: "En rupture", tone: "danger" }, critique: { label: "Rupture avant livraison", tone: "danger" }, commander: { label: "À commander", tone: "warn" },
  peremption: { label: "Perte par péremption", tone: "info" }, ok: { label: "Suffisant", tone: "ok" },
};

function Bars({ values, labels, max, tone = "bg-primary" }: { values: number[]; labels: string[]; max?: number; tone?: string }) {
  const m = Math.max(1, max ?? Math.max(...values, 1));
  return (
    <div className="flex h-40 items-end gap-1" role="img" aria-label={labels.map((l, i) => `${l} : ${values[i]}`).join(", ")}>
      {values.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[10px] text-muted">{v ? v : ""}</span>
          <div className={`w-full rounded-t ${tone}`} style={{ height: `${(v / m) * 120}px`, minHeight: v ? 2 : 0 }} />
          <span className="text-[10px] text-muted">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "direction", "medecin", "infirmier", "pharmacie", "achats", "qualite"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "affluence";
  const supabase = await createClient();
  const [{ data: att }, { data: hours }, { data: stock }, { data: epi }, { data: settings }] = await Promise.all([
    supabase.rpc("forecast_attendance", { p_days: 7 }), supabase.rpc("forecast_er_hours"), supabase.rpc("forecast_stock"), supabase.rpc("epidemic_signals"),
    supabase.from("forecast_settings").select("lead_days, safety_days, cover_days").maybeSingle(),
  ]);
  type A = { day: string; weekday: number; consultations: number; urgences: number; trend: number };
  type S = { drug_id: string; dci: string; strength: string | null; stock: number; daily: number; days_left: number | null; rupture_on: string | null; order_qty: number; expiring_loss: number; level: string };
  type E = { grp: string; label: string; this_week: number; baseline: number; threshold: number; weeks: number[]; alert: boolean };
  const a = (att ?? []) as A[], st = (stock ?? []) as S[], ep = (epi ?? []) as E[];
  const h = (hours ?? []) as { hour: number; arrivals: number }[];
  const peak = h.reduce((m, x) => (x.arrivals > m.arrivals ? x : m), { hour: 0, arrivals: 0 });
  const toOrder = st.filter((s) => ["rupture", "critique", "commander"].includes(s.level));
  const alerts = ep.filter((e) => e.alert);
  const set = settings ?? { lead_days: 15, safety_days: 15, cover_days: 90 };
  return (
    <>
      <PageHeader title="Prévisions" subtitle="Calculées chaque jour à partir de l'activité de l'établissement : affluence attendue, ruptures de stock à venir, signaux épidémiques" />
      {sp.ok && <Notice tone="ok">Paramètres enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Consultations attendues (7 j)" value={Math.round(a.reduce((t, x) => t + Number(x.consultations), 0))} hint={`tendance × ${a[0]?.trend ?? 1}`} />
        <Stat label="Médicaments à commander" value={toOrder.length} hint={`${st.filter((s) => s.level === "rupture" || s.level === "critique").length} en rupture ou avant livraison`} />
        <Stat label="Signaux épidémiques cette semaine" value={alerts.length} hint={alerts.map((x) => x.label).join(", ") || "aucun dépassement de seuil"} />
      </div>
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {VUES.map(([k, l]) => <Link key={k} href={`/previsions?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}{k === "epidemies" && alerts.length ? ` (${alerts.length})` : ""}</Link>)}
      </nav>

      {vue === "affluence" && (
        <div className="grid gap-6 lg:grid-cols-2" data-affluence>
          <Card title="Consultations attendues">
            <Bars values={a.map((x) => Number(x.consultations))} labels={a.map((x) => `${DOW[x.weekday].slice(0, 3)} ${x.day.slice(8)}`)} />
          </Card>
          <Card title="Passages aux urgences attendus">
            <Bars values={a.map((x) => Number(x.urgences))} labels={a.map((x) => `${DOW[x.weekday].slice(0, 3)} ${x.day.slice(8)}`)} tone="bg-danger" />
          </Card>
          <Card title="Arrivées aux urgences par heure (moyenne quotidienne)">
            <Bars values={h.map((x) => Number(x.arrivals))} labels={h.map((x) => (x.hour % 3 === 0 ? `${x.hour}h` : ""))} tone="bg-danger" />
            <p className="mt-2 text-sm text-muted">{peak.arrivals > 0 ? `Pic d'arrivées vers ${peak.hour} h : renforcez l'équipe de tri sur ce créneau.` : "Pas encore assez d'historique."}</p>
          </Card>
          <Card title="Méthode">
            <p className="text-sm text-muted">Pour chaque jour, moyenne du même jour de la semaine sur les 8 dernières semaines, multipliée par la tendance récente (4 dernières semaines rapportées aux 4 précédentes, bornée entre 0,7 et 1,3). Les jours fériés et les campagnes ne sont pas pris en compte.</p>
          </Card>
        </div>
      )}

      {vue === "stocks" && (
        <div className="grid gap-6 lg:grid-cols-4">
          <div className="lg:col-span-3">
            <Table head={["Médicament", "Stock", "Conso / jour", "Couverture", "Rupture prévue", "À commander", "Perte prévue", ""]} empty="Pas de stock ni de consommation enregistrés.">
              {st.map((s) => (
                <tr key={s.drug_id} data-prevision={s.dci}>
                  <Td className="font-semibold">{s.dci} <span className="text-xs font-normal text-muted">{s.strength ?? ""}</span></Td>
                  <Td>{s.stock}</Td><Td>{s.daily}</Td>
                  <Td>{s.days_left !== null ? `${s.days_left} j` : "—"}</Td>
                  <Td className="text-sm">{s.rupture_on ? dateFr(s.rupture_on) : "—"}</Td>
                  <Td className="font-semibold">{s.order_qty > 0 ? s.order_qty : "—"}</Td>
                  <Td className="text-sm">{s.expiring_loss > 0 ? `${s.expiring_loss} unités` : "—"}</Td>
                  <Td><Badge tone={LEVEL[s.level].tone}>{LEVEL[s.level].label}</Badge></Td>
                </tr>
              ))}
            </Table>
            {toOrder.length > 0 && can(me, ["admin", "achats", "pharmacie"]) && <p className="mt-3 text-sm"><Link className="text-primary underline" href="/achats/commandes/nouvelle">Préparer un bon de commande</Link></p>}
          </div>
          <Card title="Paramètres">
            <form action={saveSettings} className="flex flex-col gap-3" data-parametres>
              <Field label="Délai de livraison (jours)"><Input name="lead" inputMode="numeric" defaultValue={String(set.lead_days)} /></Field>
              <Field label="Stock de sécurité (jours)"><Input name="safety" inputMode="numeric" defaultValue={String(set.safety_days)} /></Field>
              <Field label="Une commande couvre (jours)"><Input name="cover" inputMode="numeric" defaultValue={String(set.cover_days)} /></Field>
              {can(me, ["admin", "pharmacie", "achats"]) && <Submit>Enregistrer</Submit>}
            </form>
            <p className="mt-3 text-xs text-muted">Consommation moyenne des 60 derniers jours (délivrances, ventes, préparations). La perte prévue est la quantité qui périmera avant d&apos;être consommée au rythme actuel.</p>
          </Card>
        </div>
      )}

      {vue === "epidemies" && (
        <>
          <Table head={["Groupe de maladies", "Cette semaine", "Moyenne 8 semaines", "Seuil d'alerte", "Évolution (9 semaines)", ""]}>
            {ep.map((e) => (
              <tr key={e.grp} data-signal={e.grp} className={e.alert ? "bg-danger-soft/50" : ""}>
                <Td className="font-semibold">{e.label}</Td><Td className="text-lg font-bold">{e.this_week}</Td><Td>{e.baseline}</Td><Td>{e.threshold}</Td>
                <Td><div className="w-40"><Bars values={e.weeks} labels={e.weeks.map(() => "")} max={Math.max(...e.weeks, e.threshold)} tone={e.alert ? "bg-danger" : "bg-primary"} /></div></Td>
                <Td>{e.alert ? <Badge tone="danger">Alerte</Badge> : <Badge tone="ok">Normal</Badge>}</Td>
              </tr>
            ))}
          </Table>
          <p className="mt-3 text-sm text-muted">Diagnostics codés en CIM-10 de la semaine en cours, comparés à la moyenne des 8 semaines précédentes plus 2 écarts-types (seuil minimal : 3 cas). Une alerte invite à vérifier les dossiers et, si besoin, à <Link className="text-primary underline" href="/surveillance">déclarer à la surveillance</Link>.</p>
        </>
      )}
    </>
  );
}
