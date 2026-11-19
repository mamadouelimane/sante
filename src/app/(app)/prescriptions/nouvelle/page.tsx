import Link from "next/link";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, fullName } from "@/lib/format";
import { currentDrugs } from "@/lib/drug-safety";
import { RxForm, type DrugOpt, type Line, type RxTemplate } from "../rx-form";
import { createPrescription } from "../actions";

export const metadata = { title: "Nouvelle ordonnance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  if (!sp.patient) return <Notice tone="warn">Ouvrez l&apos;ordonnance depuis le dossier d&apos;un patient, une consultation ou un séjour.</Notice>;
  const [{ data: p }, { data: drugs }, { data: lots }, { data: activeItems }, { data: templates }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, birth_date, allergies, conditions").eq("id", sp.patient).single(),
    supabase.from("drugs").select("id, dci, name, form, strength, unit, price, allergens, high_risk, atc").eq("active", true).order("dci"),
    supabase.from("stock_lots").select("drug_id, quantity").gt("quantity", 0).gt("expiry", new Date().toISOString().slice(0, 10)),
    supabase.from("prescription_items").select("duration_days, drug:drugs(id, dci, name, allergens, high_risk), prescription:prescriptions!inner(patient_id, status, created_at)")
      .eq("prescription.patient_id", sp.patient).in("prescription.status", ["a_dispenser", "partielle", "dispensee"]).gte("prescription.created_at", new Date(Date.now() - 120 * 86_400_000).toISOString()),
    supabase.from("prescription_templates").select("id, name, description, lines").order("name"),
  ]);
  if (!p) return <Notice tone="danger">Patient introuvable.</Notice>;
  // ordonnance de sortie pré-remplie depuis une conciliation validée
  let initial: Partial<Line>[] | undefined;
  if (sp.conciliation) {
    const { data: rec } = await supabase.from("med_reconciliations").select("status, items:med_reconciliation_items(drug_id, dose, new_dose, frequency, decision)").eq("id", sp.conciliation).eq("kind", "sortie").maybeSingle();
    if (rec?.status === "validee") initial = (rec.items as { drug_id: string | null; dose: string | null; new_dose: string | null; frequency: string | null; decision: string | null }[])
      .filter((i) => i.drug_id && ["poursuivre", "modifier", "nouveau"].includes(i.decision ?? "")).map((i) => ({ drugId: i.drug_id!, dose: i.new_dose || i.dose || "", frequency: i.frequency ?? "", duration: 30, quantity: 30 }));
  }
  const stock = new Map<string, number>();
  for (const l of lots ?? []) stock.set(l.drug_id, (stock.get(l.drug_id) ?? 0) + l.quantity);
  const opts: DrugOpt[] = (drugs ?? []).map((d) => ({ ...d, stock: stock.get(d.id) ?? 0 }));
  const current = currentDrugs(activeItems);
  const a = age(p.birth_date);
  const hidden: Record<string, string> = { patient_id: p.id };
  if (sp.visite) hidden.visit_id = sp.visite;
  if (sp.sejour) hidden.admission_id = sp.sejour;

  return (
    <>
      <PageHeader title="Nouvelle ordonnance" subtitle={`${fullName(p)} · ${p.file_number}${a !== null ? ` · ${a} ans` : ""}`}
        actions={<Link className="text-sm text-primary" href={`/patients/${p.id}`}>Dossier patient</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2">
        {(p.allergies ?? []).length ? <Badge tone="danger">Allergies : {p.allergies.join(", ")}</Badge> : <Badge>Aucune allergie déclarée</Badge>}
        {(p.conditions ?? []).map((c: string) => <Badge key={c} tone="warn">{c}</Badge>)}
        {current.length > 0 && <Badge tone="info">En cours : {[...new Set(current.map((c) => c.dci))].join(", ")}</Badge>}
      </div>
      <Card><RxForm drugs={opts} allergies={p.allergies ?? []} current={current} action={createPrescription} hidden={hidden} templates={(templates ?? []) as RxTemplate[]} initial={initial} /></Card>
      <p className="mt-3 text-sm"><Link className="text-primary" href="/prescriptions/types">Gérer les ordonnances types</Link></p>
    </>
  );
}
