import Link from "next/link";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, fullName } from "@/lib/format";
import type { DrugRef } from "@/lib/drug-safety";
import { RxForm, type DrugOpt } from "../rx-form";
import { createPrescription } from "../actions";

export const metadata = { title: "Nouvelle ordonnance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  if (!sp.patient) return <Notice tone="warn">Ouvrez l&apos;ordonnance depuis le dossier d&apos;un patient, une consultation ou un séjour.</Notice>;
  const [{ data: p }, { data: drugs }, { data: lots }, { data: activeItems }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, birth_date, allergies, conditions").eq("id", sp.patient).single(),
    supabase.from("drugs").select("id, dci, name, form, strength, unit, price, allergens, high_risk").eq("active", true).order("dci"),
    supabase.from("stock_lots").select("drug_id, quantity").gt("quantity", 0).gt("expiry", new Date().toISOString().slice(0, 10)),
    supabase.from("prescription_items").select("drug:drugs(id, dci, name, allergens, high_risk), prescription:prescriptions!inner(patient_id, status)")
      .eq("prescription.patient_id", sp.patient).in("prescription.status", ["a_dispenser", "partielle", "dispensee"]),
  ]);
  if (!p) return <Notice tone="danger">Patient introuvable.</Notice>;
  const stock = new Map<string, number>();
  for (const l of lots ?? []) stock.set(l.drug_id, (stock.get(l.drug_id) ?? 0) + l.quantity);
  const opts: DrugOpt[] = (drugs ?? []).map((d) => ({ ...d, stock: stock.get(d.id) ?? 0 }));
  const current = ((activeItems ?? []) as unknown as { drug: DrugRef }[]).map((x) => x.drug);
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
      <Card><RxForm drugs={opts} allergies={p.allergies ?? []} current={current} action={createPrescription} hidden={hidden} /></Card>
    </>
  );
}
