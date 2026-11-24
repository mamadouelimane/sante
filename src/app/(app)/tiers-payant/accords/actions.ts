"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { getConnector } from "@/lib/national";
import { apiPriorAuth, simulatePriorAuth } from "@/lib/prior-auth";

const back = (q: string): never => { revalidatePath("/tiers-payant/accords"); redirect(`/tiers-payant/accords?${q}`); };

export async function requestPriorAuth(f: FormData) {
  const staff = await requireRole(["admin", "medecin", "caisse", "accueil"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, payer_id, coverage_rate, member_number, rights_until, nin").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!p) back(`erreur=${encodeURIComponent("Numéro de dossier introuvable.")}`);
  if (!p!.payer_id) back(`erreur=${encodeURIComponent("Ce patient n'a pas d'organisme payeur.")}`);
  const { data: payer } = await supabase.from("payers").select("id, rate, prior_auth_threshold").eq("id", p!.payer_id!).single();
  const actId = str(f.get("act_id"));
  const { data: act } = actId ? await supabase.from("billable_acts").select("label, price").eq("id", actId).maybeSingle() : { data: null };
  const amount = toInt(f.get("amount"), act?.price ?? 0);
  const description = str(f.get("description")) ?? act?.label ?? "";
  const c = await getConnector(supabase, "sencsu");
  const { data: clinic } = await supabase.from("clinics").select("facility_code").eq("id", staff.clinic_id).single();
  const q = { member_number: p!.member_number, rights_until: p!.rights_until, amount, rate: p!.coverage_rate ?? payer?.rate ?? 80, threshold: payer?.prior_auth_threshold ?? null, description, icd: str(f.get("icd")), nin: p!.nin };
  const ans = c.mode === "api" ? await apiPriorAuth(c, q, clinic?.facility_code ?? null) : c.mode === "desactive"
    ? { status: "envoyee" as const, reference: null, approved: null, valid_until: null, reason: "Transmission électronique désactivée : demande papier" } : simulatePriorAuth(q);
  const { error } = await supabase.rpc("record_prior_auth", { p_patient: p!.id, p_payer: p!.payer_id, p_act: actId, p_description: description, p_icd: str(f.get("icd")), p_justification: str(f.get("justification")) ?? "",
    p_amount: amount, p_mode: c.mode === "desactive" ? "manuel" : c.mode, p_status: ans.status, p_reference: ans.reference, p_approved: ans.approved, p_valid: ans.valid_until, p_reason: ans.reason });
  back(error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ans.status}`);
}

export async function decidePriorAuth(id: string, f: FormData) {
  await requireRole(["admin", "caisse", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_prior_auth", { p_id: id, p_status: String(f.get("status")), p_reference: str(f.get("reference")), p_approved: toInt(f.get("approved"), 0) || null, p_valid: str(f.get("valid")), p_reason: str(f.get("reason")) });
  back(error ? `erreur=${encodeURIComponent(error.message)}` : "ok=decision");
}

export async function togglePaRule(actId: string, required: boolean) {
  await requireRole(["admin", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_prior_auth_rules", { p_act: actId, p_required: required });
  back(error ? `erreur=${encodeURIComponent(error.message)}` : "ok=regle");
}
