import { Badge, Card, Field, Input, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { dateTimeFr } from "@/lib/format";
import { CareHeader, careContext } from "../care-header";
import { assessNutrition } from "../care-actions";

export const metadata = { title: "Nutrition" };
export const dynamic = "force-dynamic";
const RISK: Record<string, { l: string; t: "ok" | "warn" | "danger" }> = { faible: { l: "Risque faible", t: "ok" }, modere: { l: "Risque modéré", t: "warn" }, eleve: { l: "Risque élevé", t: "danger" } };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { supabase, a, p, open } = await careContext(id);
  const { data: rows } = await supabase.from("nutrition_assessments").select("*, who:profiles(full_name)").eq("patient_id", p.id).order("assessed_at", { ascending: false }).limit(30);
  const list = rows ?? [];
  const last = list[0];
  const first = list.at(-1);
  const months = p.birth_date ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / (30.4375 * 864e5)) : null;
  const child = months !== null && months >= 6 && months <= 59;
  return (
    <>
      <CareHeader title="Nutrition" id={id} p={p} ward={(a.ward as unknown as { name: string }).name} sp={sp} ok={{ evaluation: "Évaluation enregistrée." }} />
      {last && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm" data-dernier>
          <Badge tone={RISK[last.risk].t}>{RISK[last.risk].l}</Badge>
          {last.nrs_score !== null && <Badge>NRS-2002 : {last.nrs_score}</Badge>}{last.bmi && <Badge>IMC {String(last.bmi).replace(".", ",")}</Badge>}{last.muac_mm && <Badge>PB {last.muac_mm} mm</Badge>}
          {first && first.id !== last.id && <Badge tone={Number(last.weight_kg) < Number(first.weight_kg) ? "warn" : "ok"} data-evolution>Poids {String(first.weight_kg).replace(".", ",")} → {String(last.weight_kg).replace(".", ",")} kg</Badge>}
          {last.plan && <span className="text-muted">Plan : {last.plan}</span>}
        </div>
      )}
      {open && can(staff, ["admin", "medecin", "infirmier"]) && (
        <Card title="Nouvelle évaluation">
          <form action={assessNutrition.bind(null, id, p.id)} className="grid gap-3 sm:grid-cols-6" data-evaluation>
            <Field label="Poids (kg)"><Input name="weight" inputMode="decimal" required /></Field>
            <Field label="Taille (cm)"><Input name="height" inputMode="decimal" /></Field>
            <Field label={`Périmètre brachial (mm)${child ? " *" : ""}`}><Input name="muac" inputMode="numeric" required={child} /></Field>
            <Field label="Perte de poids en 3 mois (%)"><Input name="loss" inputMode="decimal" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="intake" value="1" /> Apports réduits cette semaine</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="severe" value="1" /> Pathologie sévère (réanimation, cancer…)</label>
            <Field label="Voie"><Select name="route" defaultValue="orale"><option value="orale">Orale</option><option value="enterale">Entérale</option><option value="parenterale">Parentérale</option></Select></Field>
            <Field label="Régime (transmis à la restauration)" className="sm:col-span-2"><Input name="diet" placeholder="Hyperprotéiné, sans sel…" /></Field>
            <Field label="Compléments" className="sm:col-span-3"><Input name="supplements" placeholder="F-75, F-100, ATPE, compléments oraux…" /></Field>
            <Field label="Plan" className="sm:col-span-6"><Input name="plan" placeholder="Objectif, fractionnement, réévaluation à J7" /></Field>
            <div className="sm:col-span-6"><Submit>Évaluer</Submit></div>
          </form>
          <p className="mt-2 text-xs text-muted">{child ? "Enfant de 6 à 59 mois : classement OMS par le périmètre brachial (moins de 115 mm : malnutrition aiguë sévère ; moins de 125 mm : modérée)." : "NRS-2002 simplifié : état nutritionnel (IMC, perte de poids), apports, sévérité de la maladie, âge de 70 ans ou plus. Score de 3 ou plus : risque élevé, prise en charge nutritionnelle."}</p>
        </Card>
      )}
      <Card title="Évaluations" className="mt-6">
        <Table head={["Date", "Poids", "IMC", "PB", "Score", "Risque", "Régime", "Par"]} empty="Aucune évaluation.">
          {list.map((r) => <tr key={r.id} data-eval={r.risk}><Td>{dateTimeFr(r.assessed_at)}</Td><Td>{String(r.weight_kg).replace(".", ",")} kg</Td><Td>{r.bmi ?? "—"}</Td><Td>{r.muac_mm ?? "—"}</Td><Td>{r.nrs_score ?? "—"}</Td><Td><Badge tone={RISK[r.risk].t}>{RISK[r.risk].l}</Badge></Td><Td>{r.diet ?? "—"}{r.supplements ? ` · ${r.supplements}` : ""}</Td><Td className="text-xs">{(r.who as { full_name: string } | null)?.full_name ?? "—"}</Td></tr>)}
        </Table>
      </Card>
    </>
  );
}
