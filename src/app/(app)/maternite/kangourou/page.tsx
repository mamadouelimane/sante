import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { saveKmc } from "./actions";

export const dynamic = "force-dynamic";
type Nb = { id: string; sex: string | null; weight_g: number | null; neonatal_unit: boolean | null; unit_discharged_at: string | null; delivery: { delivered_at: string; ga_weeks: number | null; pregnancy: { patient: { first_name: string; last_name: string } | null } | null } | null };
type Ck = { newborn_id: string; checked_at: string; weight_g: number | null; kangaroo_hours: number | null; feeding: string | null; danger_signs: string[] | null };
const fmt = (n: number, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",");

/**
 * Méthode mère kangourou : nouveau-nés de faible poids (< 2 500 g) des 60 derniers jours, jours de vie, poids de naissance et actuel,
 * prise de poids des 7 derniers jours (g/kg/j), heures de portage, critères de sortie de l'établissement (vides par défaut),
 * suivi après la sortie (dernier contrôle, retard selon le délai fixé).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const [{ data: nb }, { data: set }] = await Promise.all([
    supabase.from("newborns").select("id, sex, weight_g, neonatal_unit, unit_discharged_at, delivery:deliveries!inner(delivered_at, ga_weeks, pregnancy:pregnancies(patient:patients(first_name, last_name)))")
      .lt("weight_g", 2500).eq("alive", true).gte("delivery.delivered_at", since),
    supabase.from("kmc_settings").select("min_weight_g, min_gain_gkgd, min_hours, followup_days").maybeSingle(),
  ]);
  const N = (nb ?? []) as unknown as Nb[];
  const { data: ck } = N.length ? await supabase.from("newborn_checks").select("newborn_id, checked_at, weight_g, kangaroo_hours, feeding, danger_signs").in("newborn_id", N.map((x) => x.id)).order("checked_at") : { data: [] };
  const Ck = (ck ?? []) as Ck[], now = Date.now();
  const rows = N.map((b) => {
    const c = Ck.filter((x) => x.newborn_id === b.id), w = c.filter((x) => x.weight_g);
    const last = w.at(-1), cur = last?.weight_g ?? b.weight_g ?? null;
    const ref = [...w].reverse().find((x) => +new Date(x.checked_at) <= +new Date(last?.checked_at ?? 0) - 6 * 86_400_000) ?? (w.length > 1 ? w[0] : null);
    const days = ref && last ? (+new Date(last.checked_at) - +new Date(ref.checked_at)) / 86_400_000 : 0;
    const gain = ref && last && days >= 1 ? ((last.weight_g! - ref.weight_g!) / (((last.weight_g! + ref.weight_g!) / 2) / 1000)) / days : null;
    const hrs = c.filter((x) => x.kangaroo_hours != null).slice(-3), avgH = hrs.length ? hrs.reduce((s, x) => s + Number(x.kangaroo_hours), 0) / hrs.length : null;
    const crit = [set?.min_weight_g != null ? cur != null && cur >= set.min_weight_g : null, set?.min_gain_gkgd != null ? gain != null && gain >= Number(set.min_gain_gkgd) : null, set?.min_hours != null ? avgH != null && avgH >= Number(set.min_hours) : null].filter((x) => x !== null);
    const lastCheck = c.at(-1)?.checked_at ?? null;
    return { b, c, cur, gain, avgH, ready: crit.length > 0 && crit.every(Boolean), dol: Math.floor((now - +new Date(b.delivery!.delivered_at)) / 86_400_000), lastCheck,
      danger: (c.at(-1)?.danger_signs ?? []).length > 0, out: !!b.unit_discharged_at, late: !!b.unit_discharged_at && !!set?.followup_days && (now - +new Date(lastCheck ?? b.unit_discharged_at)) / 86_400_000 > set.followup_days };
  });
  const inUnit = rows.filter((r) => !r.out), after = rows.filter((r) => r.out);
  const noCrit = !set || [set.min_weight_g, set.min_gain_gkgd, set.min_hours].every((x) => x == null);
  const card = (r: (typeof rows)[number]) => (
    <article key={r.b.id} className={`rounded-[var(--radius-card)] border-2 bg-surface p-3 text-sm ${r.danger ? "border-danger" : "border-line"}`} data-bebe={r.b.id}>
      <header className="flex items-start justify-between gap-2"><Link className="font-semibold" href={`/maternite/nouveau-ne/${r.b.id}`}>Bébé de {r.b.delivery?.pregnancy?.patient ? fullName(r.b.delivery.pregnancy.patient) : "—"}</Link>
        {r.ready && !r.out && <Badge tone="ok">critères de sortie atteints</Badge>}{r.danger && <Badge tone="danger">signes de danger</Badge>}</header>
      <p className="text-xs text-muted">J{r.dol}{r.b.delivery?.ga_weeks ? ` · né à ${r.b.delivery.ga_weeks} SA` : ""} · naissance {r.b.weight_g} g</p>
      <p data-poids>Poids actuel {r.cur ?? "—"} g{r.gain !== null ? ` · prise de poids ${fmt(r.gain)} g/kg/j` : ""}</p>
      <p data-portage>Portage {r.avgH !== null ? `${fmt(r.avgH)} h/jour (3 derniers relevés)` : "non relevé"}</p>
      {r.out && <p className={r.late ? "font-semibold text-danger" : ""} data-suivi>Sorti le {dateFr(r.b.unit_discharged_at!)} · dernier contrôle {r.lastCheck ? dateFr(r.lastCheck) : "aucun"}{r.late ? " · suivi en retard" : ""}</p>}
    </article>);
  return (
    <>
      <PageHeader title="Méthode mère kangourou" subtitle="Nouveau-nés de faible poids des 60 derniers jours" actions={<Link className="text-sm text-primary" href="/maternite/neonatologie">Néonatologie</Link>} />
      {sp.ok && <Notice tone="ok">Critères enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {noCrit && <Notice tone="info">Aucun critère de sortie n&apos;est fixé : renseignez ceux du protocole de l&apos;établissement (poids, prise de poids, heures de portage) pour repérer les bébés prêts à sortir.</Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="En unité kangourou" value={inUnit.length} />
        <Stat label="Critères de sortie atteints" value={noCrit ? "—" : inUnit.filter((r) => r.ready).length} />
        <Stat label="Suivis après la sortie" value={after.length} />
        <Stat label="Suivi en retard" value={set?.followup_days ? after.filter((r) => r.late).length : "délai non fixé"} />
      </div>
      <Card title="En unité"><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-unite>{inUnit.map(card)}</div>{!inUnit.length && <p className="text-sm text-muted">Aucun.</p>}</Card>
      <Card title="Suivi après la sortie" className="mt-4"><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-apres>{after.map(card)}</div>{!after.length && <p className="text-sm text-muted">Aucun.</p>}</Card>
      {can(staff, ["admin", "medecin"]) && (
        <Card title="Critères de l'établissement" className="mt-4 max-w-2xl">
          <form action={saveKmc} className="grid grid-cols-2 gap-2" data-form-kmc>
            <Field label="Poids minimal de sortie (g)"><Input name="min_weight_g" type="number" defaultValue={set?.min_weight_g ?? ""} /></Field>
            <Field label="Prise de poids minimale (g/kg/j)"><Input name="min_gain_gkgd" defaultValue={set?.min_gain_gkgd ?? ""} /></Field>
            <Field label="Portage minimal (h/jour)"><Input name="min_hours" defaultValue={set?.min_hours ?? ""} /></Field>
            <Field label="Contrôle après sortie au plus tard tous les (jours)"><Input name="followup_days" type="number" defaultValue={set?.followup_days ?? ""} /></Field>
            <div className="col-span-2"><Submit variant="secondary">Enregistrer</Submit></div>
          </form>
        </Card>)}
    </>
  );
}
