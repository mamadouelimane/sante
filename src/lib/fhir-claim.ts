// Demandes de remboursement au format HL7 FHIR R4 (ressource Claim), une par facture prise en charge.
// Utilisé pour l'envoi des bordereaux à SEN-CSU et exposé par l'API FHIR de l'établissement.
import type { SupabaseClient } from "@supabase/supabase-js";
import { SYS } from "./fhir";

export const SYS_CLAIM = {
  invoice: "https://gravity-sante.sn/fhir/NamingSystem/facture",
  facility: "https://sante.gouv.sn/fhir/NamingSystem/etablissement",
  member: "https://sencsu.sn/fhir/NamingSystem/adherent",
  claimType: "http://terminology.hl7.org/CodeSystem/claim-type",
  act: "https://gravity-sante.sn/fhir/CodeSystem/type-ligne",
};
type Inv = { id: string; number: number; issued_at: string; total: number; payer_amount: number; patient_amount: number; coverage_rate: number; admission_id: string | null; free_care_proof: string | null;
  patient: { id: string; first_name: string; last_name: string; sex: string | null; birth_date: string | null; nin: string | null; member_number: string | null; file_number: string; rights_until: string | null } | null;
  items: { id: string; kind: string; label: string; quantity: number; unit_price: number }[] };
export const CLAIM_SELECT = "id, number, issued_at, total, payer_amount, patient_amount, coverage_rate, admission_id, free_care_proof, patient:patients(id, first_name, last_name, sex, birth_date, nin, member_number, file_number, rights_until), items:invoice_items(id, kind, label, quantity, unit_price)";
const money = (v: number) => ({ value: Number(v), currency: "XOF" });

export function claimResource(inv: Inv, clinic: { id: string; name: string; facility_code: string | null }, payer: { id: string; name: string }) {
  const p = inv.patient!;
  return {
    resourceType: "Claim", id: inv.id,
    identifier: [{ system: SYS_CLAIM.invoice, value: `${clinic.facility_code ?? clinic.id}-${String(inv.number).padStart(5, "0")}` }],
    status: "active", use: "claim",
    type: { coding: [{ system: SYS_CLAIM.claimType, code: inv.admission_id ? "institutional" : "professional" }] },
    patient: { identifier: p.nin ? { system: SYS.nin, value: p.nin } : { system: SYS.file, value: p.file_number }, display: `${p.first_name} ${p.last_name}` },
    created: inv.issued_at,
    provider: { identifier: { system: SYS_CLAIM.facility, value: clinic.facility_code ?? clinic.id }, display: clinic.name },
    insurer: { display: payer.name },
    priority: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/processpriority", code: "normal" }] },
    insurance: [{ sequence: 1, focal: true, coverage: { identifier: { system: SYS_CLAIM.member, value: p.member_number ?? "" }, display: `${payer.name} — ${inv.coverage_rate} %` } }],
    ...(inv.free_care_proof ? { supportingInfo: [{ sequence: 1, category: { text: "Justificatif de gratuité" }, valueString: inv.free_care_proof }] } : {}),
    item: inv.items.map((it, i) => ({
      sequence: i + 1, productOrService: { coding: [{ system: SYS_CLAIM.act, code: it.kind }], text: it.label },
      quantity: { value: it.quantity }, unitPrice: money(it.unit_price), net: money(it.quantity * it.unit_price),
    })),
    total: money(inv.total),
    extension: [{ url: "https://gravity-sante.sn/fhir/StructureDefinition/part-organisme", valueMoney: money(inv.payer_amount) }],
  };
}

/** Bundle des Claim d'un bordereau. */
export async function batchClaims(db: SupabaseClient, batchId: string) {
  const { data: b } = await db.from("claim_batches").select("id, number, payer:payers(id, name), clinic:clinics(id, name, facility_code)").eq("id", batchId).single();
  const { data: invs } = await db.from("invoices").select(CLAIM_SELECT).eq("batch_id", batchId).order("number");
  const clinic = b!.clinic as unknown as { id: string; name: string; facility_code: string | null };
  const payer = b!.payer as unknown as { id: string; name: string };
  const list = (invs ?? []) as unknown as Inv[];
  return {
    invoices: list,
    bundle: { resourceType: "Bundle", type: "collection", timestamp: new Date().toISOString(), identifier: { system: SYS_CLAIM.invoice, value: `BORDEREAU-${b!.number}` },
      entry: list.map((inv) => ({ fullUrl: `urn:uuid:${inv.id}`, resource: claimResource(inv, clinic, payer) })) },
  };
}
