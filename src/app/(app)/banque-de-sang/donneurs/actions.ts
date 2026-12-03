"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const B = "/banque-de-sang/donneurs";
const back = (error: { message: string } | null, ok: string, extra = "") => { revalidatePath(B); revalidatePath("/banque-de-sang"); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}${extra}`}`); };
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s === "" ? null : Number(s); };

export async function saveSettings(f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).from("blood_donation_settings").upsert({ clinic_id: staff.clinic_id, min_days_men: num(f.get("min_days_men")), min_days_women: num(f.get("min_days_women")),
    min_age: num(f.get("min_age")), max_age: num(f.get("max_age")), updated_at: new Date().toISOString() });
  back(error && { message: "Valeurs hors limites" }, "regles");
}
export async function addDonor(f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const g = String(f.get("group") ?? "");
  const { error } = await (await createClient()).from("blood_donors").insert({ clinic_id: staff.clinic_id, first_name: str(f.get("first_name")), last_name: str(f.get("last_name")),
    sex: String(f.get("sex")), birth_date: str(f.get("birth_date")), phone: str(f.get("phone")), abo: g ? g.replace(/[+-]$/, "") : null, rh: g ? g.slice(-1) : null });
  back(error, "donneur");
}
export async function recordDonation(donor: string, outcome: "prelevee" | "ajournee", f: FormData) {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).rpc("record_blood_donation", { p_donor: donor, p_outcome: outcome, p_unit_number: str(f.get("unit_number")), p_expiry: str(f.get("expiry")),
    p_campaign: str(f.get("campaign_id")), p_reason: str(f.get("reason")), p_deferred_until: str(f.get("until")) });
  back(error, outcome);
}
export async function addCampaign(f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).from("blood_campaigns").insert({ clinic_id: staff.clinic_id, name: str(f.get("name")), place: str(f.get("place")), held_on: str(f.get("held_on")), target: num(f.get("target")) });
  back(error, "collecte");
}
export async function callDonors(campaign: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const { data, error } = await (await createClient()).rpc("blood_campaign_call", { p_campaign: campaign, p_group: str(f.get("group")) });
  back(error, "appel", `&n=${data ?? 0}`);
}
