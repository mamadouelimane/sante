import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateTimeFr, fcfa, fullName, unitFr } from "@/lib/format";
import { RX_STATUS } from "@/lib/labels";
import { AWARE, aware } from "@/lib/antibiotics";
import { cancelPrescription, dispense } from "../actions";
import { billPrescription } from "../../factures/actions";
import { BILLING } from "@/lib/types";

export const metadata = { title: "Ordonnance" };
const OK: Record<string, string> = { cree: "Ordonnance enregistrée : elle apparaît à la pharmacie.", cree_modele: "Ordonnance enregistrée, et ajoutée aux ordonnances types.", delivre: "Délivrance enregistrée, stock mis à jour.", rien: "Aucune quantité saisie.", annulee: "Ordonnance annulée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "pharmacie", "direction", "caisse", "accueil"])) notFound();
  const supabase = await createClient();
  const { data: rx } = await supabase.from("prescriptions")
    .select("*, patient:patients(id, first_name, last_name, file_number, allergies), prescriber:profiles!prescriptions_prescriber_id_fkey(full_name), items:prescription_items(id, dose, route, frequency, duration_days, quantity, instructions, indication, dispensed, drug:drugs(id, dci, form, strength, unit, price, high_risk, atc))")
    .eq("id", id).maybeSingle();
  if (!rx) notFound();
  type It = { id: string; dose: string; route: string; frequency: string; duration_days: number; quantity: number; instructions: string | null; indication: string | null; dispensed: number; drug: { id: string; dci: string; form: string; strength: string | null; unit: string; price: number; high_risk: boolean; atc: string | null } };
  const items = (rx.items ?? []) as It[];
  const p = rx.patient as { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] };
  const { data: lots } = await supabase.from("stock_lots").select("drug_id, quantity").in("drug_id", items.map((i) => i.drug.id)).gt("quantity", 0).gt("expiry", new Date().toISOString().slice(0, 10));
  const stock = new Map<string, number>();
  for (const l of lots ?? []) stock.set(l.drug_id, (stock.get(l.drug_id) ?? 0) + l.quantity);
  const pharma = can(staff, ["admin", "pharmacie"]) && rx.status !== "annulee" && rx.status !== "dispensee";
  const total = items.reduce((s, i) => s + i.dispensed * i.drug.price, 0);

  await logAccess(p.id, "ordonnance", id);
  return (
    <>
      <PageHeader title={`Ordonnance n° ${rx.number}`} subtitle={`${fullName(p)} · ${p.file_number} · ${dateTimeFr(rx.created_at)} · ${(rx.prescriber as { full_name: string } | null)?.full_name ?? ""}`}
        actions={<>
          <LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton>
          <LinkButton variant="secondary" href={`/prescriptions/${id}/imprimer`}>Imprimer</LinkButton>
          {can(staff, BILLING) && !rx.admission_id && items.some((i) => i.dispensed > 0) && <form action={billPrescription.bind(null, id)}><Submit>Facturer la délivrance</Submit></form>}
          {can(staff, ["admin", "medecin"]) && rx.status === "a_dispenser" && <form action={cancelPrescription.bind(null, id)}><Submit variant="ghost">Annuler</Submit></form>}
        </>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2">
        <Badge tone={RX_STATUS[rx.status]?.tone}>{RX_STATUS[rx.status]?.label}</Badge>
        {(p.allergies ?? []).length > 0 && <Badge tone="danger">Allergies : {p.allergies.join(", ")}</Badge>}
        {rx.alerts_overridden && <Badge tone="warn">Alerte passée outre</Badge>}
        <Badge>Code de vérification <span className="font-mono" data-rx-code>{rx.verification_code}</span></Badge>
      </div>
      {rx.alerts_overridden && <Notice tone="warn"><b>Justification du prescripteur :</b> {rx.alerts_overridden}</Notice>}
      <Card>
        <form action={dispense.bind(null, id)}>
          <Table head={["Médicament", "Posologie", "Prescrit", "Délivré", "Stock", pharma ? "À délivrer" : ""]}>
            {items.map((i) => {
              const left = i.quantity - i.dispensed;
              return (
                <tr key={i.id} data-item={i.drug.dci}>
                  <Td><b>{i.drug.dci}</b> <span className="text-muted">{i.drug.form} {i.drug.strength}</span>{i.drug.high_risk && <div><Badge tone="warn">haut risque</Badge></div>}
                    {aware(i.drug.atc) && <div className="mt-1 text-xs"><Badge tone={AWARE[aware(i.drug.atc)!].tone}>Antibiotique · {AWARE[aware(i.drug.atc)!].label}</Badge> {i.indication && <span className="text-muted" data-indication>{i.indication}</span>}</div>}</Td>
                  <Td>{i.dose} · {i.route} · {i.frequency} · {i.duration_days} j{i.instructions ? <div className="text-xs text-muted">{i.instructions}</div> : null}</Td>
                  <Td className="tabular-nums">{i.quantity} {unitFr(i.drug.unit, i.quantity)}</Td>
                  <Td className="tabular-nums">{i.dispensed}</Td>
                  <Td className="tabular-nums">{stock.get(i.drug.id) ?? 0}</Td>
                  <Td>{pharma && left > 0 ? <input name={`qty_${i.id}`} type="number" min={0} max={left} defaultValue={Math.min(left, stock.get(i.drug.id) ?? 0)} className="w-20 rounded-lg border border-line px-2 py-1 text-sm" /> : null}</Td>
                </tr>
              );
            })}
          </Table>
          {rx.notes && <p className="mt-3 text-sm"><b>Remarques :</b> {rx.notes}</p>}
          <div className="mt-4 flex items-center justify-between">
            <span className="text-sm text-muted">Valeur délivrée : <b className="text-ink">{fcfa(total)}</b></span>
            {pharma && <Submit>Délivrer</Submit>}
          </div>
        </form>
      </Card>
      {rx.visit_id && <p className="mt-4 text-sm"><Link className="text-primary" href={`/opd/${rx.visit_id}`}>Consultation d&apos;origine</Link></p>}
      {rx.admission_id && <p className="mt-4 text-sm"><Link className="text-primary" href={`/admissions/${rx.admission_id}`}>Séjour d&apos;origine</Link></p>}
    </>
  );
}
