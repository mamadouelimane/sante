"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;

export async function sellCounter(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const ids = f.getAll("drug_id").map(String), qtys = f.getAll("qty").map((x) => Number(x));
  const items = ids.map((id, i) => ({ drug_id: id, qty: qtys[i] })).filter((x) => x.drug_id && x.qty > 0);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("counter_sale", {
    p_items: items, p_customer: str(f.get("customer")), p_phone: str(f.get("phone")), p_prescriber: str(f.get("prescriber")),
    p_rx_date: str(f.get("rx_date")), p_method: String(f.get("method") ?? "especes"), p_reference: str(f.get("reference")),
  });
  if (error) redirect(`/pharmacie/comptoir?erreur=${enc(error.message)}`);
  revalidatePath("/pharmacie/comptoir");
  redirect(`/pharmacie/comptoir/${data}`);
}
export async function cancelCounter(id: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_counter_sale", { p_sale: id, p_reason: String(f.get("reason") ?? "") });
  if (error) redirect(`/pharmacie/comptoir/${id}?erreur=${enc(error.message)}`);
  redirect(`/pharmacie/comptoir/${id}?ok=annulee`);
}

export async function makePreparation(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const ids = f.getAll("drug_id").map(String), qtys = f.getAll("qty").map((x) => Number(x));
  const comps = ids.map((id, i) => ({ drug_id: id, qty: qtys[i] })).filter((x) => x.drug_id && x.qty > 0);
  const supabase = await createClient();
  const { error } = await supabase.rpc("make_preparation", {
    p_patient: str(f.get("patient_id")), p_name: String(f.get("name") ?? ""), p_formula: String(f.get("formula") ?? ""), p_components: comps,
    p_quantity: Number(f.get("quantity") ?? 1), p_unit: str(f.get("unit")), p_days: Number(f.get("days") ?? 30),
  });
  if (error) redirect(`/pharmacie/preparations?erreur=${enc(error.message)}`);
  revalidatePath("/pharmacie/preparations");
  redirect("/pharmacie/preparations?ok=preparee");
}
export async function preparationAction(id: string, action: "verifier" | "delivrer" | "detruire") {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("preparation_action", { p_id: id, p_action: action });
  if (error) redirect(`/pharmacie/preparations?erreur=${enc(error.message)}`);
  revalidatePath("/pharmacie/preparations");
  redirect(`/pharmacie/preparations?ok=${action}`);
}

export async function reportAdr(f: FormData) {
  await requireRole(["admin", "pharmacie", "medecin", "infirmier"]);
  const patient = String(f.get("patient_id") ?? "");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_adr", {
    p_patient: patient, p_drug: str(f.get("drug_id")), p_drug_name: str(f.get("drug_name")), p_lot: str(f.get("lot")), p_indication: str(f.get("indication")),
    p_started: str(f.get("started_on")), p_reaction: String(f.get("reaction") ?? ""), p_onset: str(f.get("onset_date")), p_seriousness: String(f.get("seriousness") ?? ""),
    p_outcome: String(f.get("outcome") ?? "en_cours"), p_action: String(f.get("action_taken") ?? "arret"), p_rechallenge: String(f.get("rechallenge") ?? "non_fait"),
    p_other: str(f.get("other_drugs")), p_allergy: f.get("allergy") === "on",
  });
  if (error) redirect(`/pharmacie/vigilance/nouvelle?patient=${patient}&erreur=${enc(error.message)}`);
  redirect(`/pharmacie/vigilance/${data}?ok=declaree`);
}
export async function transmitAdr(id: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("transmit_adr", { p_id: id, p_ref: str(f.get("ref")) });
  if (error) redirect(`/pharmacie/vigilance/${id}?erreur=${enc(error.message)}`);
  redirect(`/pharmacie/vigilance/${id}?ok=transmise`);
}
