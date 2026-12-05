import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { ANC_SCHEDULE, ancAlerts, gaWeeks, nextContactWeek } from "@/lib/maternity";
import { declarePregnancy } from "./actions";

export const metadata = { title: "Mère et enfant" };
const RISKS = ["Âge < 18 ans", "Âge > 35 ans", "Grande multiparité (≥ 5)", "Césarienne antérieure", "HTA", "Diabète", "Drépanocytose", "VIH", "Grossesse multiple", "Antécédent de mort-né"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const month = new Date(); month.setUTCDate(1);
  const [{ data: preg }, { count: births }, chosen] = await Promise.all([
    supabase.from("pregnancies").select("id, lmp, edd, gravida, para, risk_factors, patient:patients(id, first_name, last_name, file_number, phone), visits:anc_visits(visit_date, ga_weeks, sys, dia, proteinuria, hb, fetal_hr, danger_signs, hiv_test, syphilis_test, next_visit)").eq("status", "en_cours").order("edd"),
    supabase.from("deliveries").select("id", { count: "exact", head: true }).gte("delivered_at", month.toISOString()),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number, sex").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  type V = { visit_date: string; ga_weeks: number | null; next_visit: string | null } & Parameters<typeof ancAlerts>[0];
  type P = { id: string; lmp: string; edd: string; gravida: number; para: number; risk_factors: string[]; patient: { id: string; first_name: string; last_name: string; file_number: string; phone: string | null } | null; visits: V[] };
  const today = new Date().toISOString().slice(0, 10);
  const rows = ((preg ?? []) as unknown as P[]).filter((p) => p.patient).map((p) => {
    const ga = gaWeeks(p.lmp).weeks;
    const visits = [...p.visits].sort((a, b) => a.visit_date.localeCompare(b.visit_date));
    const last = visits.at(-1);
    const expected = ANC_SCHEDULE.filter((w) => w <= ga).length;
    const alerts = last ? ancAlerts(last) : [];
    const late = last?.next_visit ? last.next_visit < today : ga >= 12 && visits.length === 0;
    return { p, ga, visits, last, expected, alerts, late, highRisk: p.risk_factors.length > 0 || alerts.some((a) => a.level === "danger") };
  });
  let matches: { id: string; first_name: string; last_name: string; file_number: string }[] = [];
  const q = (sp.q ?? "").trim();
  if (q && !chosen.data) {
    const safe = q.replace(/[%,()]/g, " ");
    matches = (await supabase.from("patients").select("id, first_name, last_name, file_number").neq("sex", "M").or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%`).limit(8)).data ?? [];
  }
  const patient = chosen.data;

  return (
    <>
      <PageHeader title="Mère et enfant" subtitle="Grossesses suivies, 8 contacts prénatals recommandés par l'OMS, accouchements"
        actions={<><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/salle-naissance">Salle de naissance</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/postnatal">Suivi postnatal</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/neonatologie">Néonatologie</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/echographies">Échographies</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/indicateurs">Robson et indicateurs</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/revues">Revues des décès</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/planification">Planification familiale</Link>
          <Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/maternite/pcime">PCIME</Link></>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Grossesses suivies" value={rows.length} />
        <Stat label="À haut risque" value={rows.filter((r) => r.highRisk).length} />
        <Stat label="Rendez-vous de CPN manqués" value={rows.filter((r) => r.late).length} hint="à relancer par téléphone" />
        <Stat label="Accouchements ce mois-ci" value={births ?? 0} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Patiente", "Âge gestationnel", "Terme prévu", "Contacts", "Dernière CPN", "Alertes"]} empty="Aucune grossesse suivie.">
            {rows.map(({ p, ga, visits, last, expected, alerts, late, highRisk }) => (
              <tr key={p.id} data-preg={p.patient!.file_number} className={highRisk ? "bg-danger-soft/40" : ""}>
                <Td><Link className="font-semibold text-primary" href={`/maternite/${p.id}`}>{fullName(p.patient)}</Link><div className="text-xs text-muted">G{p.gravida} P{p.para} · {p.patient!.phone ?? p.patient!.file_number}</div></Td>
                <Td className="tabular-nums">{ga} SA</Td>
                <Td className="tabular-nums">{dateFr(p.edd)}</Td>
                <Td className={`tabular-nums ${visits.length < expected ? "font-semibold text-warn" : ""}`}>{visits.length} / {expected} attendus</Td>
                <Td className="tabular-nums">{last ? dateFr(last.visit_date) : "—"}{late && <div><Badge tone="warn">RDV manqué</Badge></div>}</Td>
                <Td>{alerts.length ? <Badge tone={alerts.some((a) => a.level === "danger") ? "danger" : "warn"}>{alerts.length} alerte(s)</Badge> : p.risk_factors.length ? <Badge tone="warn">{p.risk_factors.length} facteur(s) de risque</Badge> : <Badge tone="ok">RAS</Badge>}<div className="text-xs text-muted">Prochain contact : {nextContactWeek(ga) ? `${nextContactWeek(ga)} SA` : "accouchement"}</div></Td>
              </tr>
            ))}
          </Table>
        </div>
        <Card title="Déclarer une grossesse" className="h-fit">
          {!patient ? (
            <>
              <form className="flex gap-2"><Input name="q" defaultValue={q} placeholder="Nom, téléphone, dossier" /><Button variant="secondary" type="submit">Chercher</Button></form>
              {q && <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
                {matches.length === 0 && <li className="px-3 py-2 text-muted">Aucune patiente. <Link className="text-primary" href="/patients/nouveau">Créer le dossier</Link></li>}
                {matches.map((m) => <li key={m.id} className="flex justify-between px-3 py-2"><span>{fullName(m)} <span className="text-muted">{m.file_number}</span></span><Link className="font-semibold text-primary" href={`/maternite?patient=${m.id}`}>Choisir</Link></li>)}
              </ul>}
            </>
          ) : (
            <form action={declarePregnancy} className="flex flex-col gap-3">
              <input type="hidden" name="patient_id" value={patient.id} />
              <p className="text-sm"><b>{fullName(patient)}</b> <span className="text-muted">{patient.file_number}</span></p>
              <Field label="Date des dernières règles"><Input name="lmp" type="date" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Gestité (G)"><Input name="gravida" type="number" min={1} defaultValue={1} /></Field>
                <Field label="Parité (P)"><Input name="para" type="number" min={0} defaultValue={0} /></Field>
                <Field label="Césariennes antérieures"><Input name="previous_cs" type="number" min={0} max={10} defaultValue={0} /></Field>
              </div>
              <fieldset className="text-sm"><legend className="mb-1 font-medium">Facteurs de risque</legend>
                {RISKS.map((r) => <label key={r} className="flex items-center gap-2"><input type="checkbox" name="risk" value={r} /> {r}</label>)}
              </fieldset>
              <Submit>Ouvrir le suivi</Submit>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
