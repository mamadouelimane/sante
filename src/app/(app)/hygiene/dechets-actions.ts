"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(/\s/g, "").replace(",", "."); return s === "" ? null : Number(s); };
const STREAMS = ["dasri", "piquants", "anatomiques", "chimiques", "medicaments", "daom"];

export async function recordWaste(f: FormData) {
  const staff = await requireRole(["admin", "technique", "qualite", "infirmier", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.from("waste_productions").insert({ clinic_id: staff.clinic_id, department_id: str(f.get("department_id")), stream: String(f.get("stream") ?? ""), containers: toInt(f.get("containers")) || null, weight_kg: num(f.get("weight_kg")) });
  if (error) redirect(`/hygiene/dechets?erreur=${msg(error.message.includes("check") || error.message.includes("null") ? "Service, filière et poids sont obligatoires." : error.message)}`);
  revalidatePath("/hygiene/dechets"); redirect("/hygiene/dechets?ok=production");
}
export async function recordRemoval(f: FormData) {
  await requireRole(["admin", "technique", "qualite"]);
  const supabase = await createClient();
  const streams = STREAMS.filter((s) => f.get(`s_${s}`) === "on");
  const { error } = await supabase.rpc("record_waste_removal", { p_provider: str(f.get("provider")) ?? "", p_manifest: str(f.get("manifest_no")) ?? "", p_treatment: String(f.get("treatment") ?? "incineration"), p_streams: streams });
  if (error) redirect(`/hygiene/dechets?erreur=${msg(error.message.includes("check") ? "Prestataire et n° de bordereau obligatoires." : error.message)}`);
  revalidatePath("/hygiene/dechets"); redirect("/hygiene/dechets?ok=enlevement");
}
export async function saveWasteSettings(f: FormData) {
  const staff = await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  const { error } = await supabase.from("waste_settings").upsert({ clinic_id: staff.clinic_id, max_storage_hours: num(f.get("max_storage_hours")), sha_target_l_per_1000: num(f.get("sha_target_l_per_1000")), updated_at: new Date().toISOString() });
  const back = String(f.get("back") ?? "/hygiene/dechets");
  if (error) redirect(`${back}?erreur=${msg(error.message)}`);
  revalidatePath(back); redirect(`${back}?ok=parametres`);
}
export async function recordSha(f: FormData) {
  const staff = await requireRole(["admin", "qualite", "pharmacie", "technique"]);
  const supabase = await createClient();
  const month = String(f.get("month") ?? "");
  if (!/^\d{4}-\d{2}$/.test(month)) redirect(`/hygiene/mains?erreur=${msg("Mois invalide.")}`);
  const { error } = await supabase.from("sha_consumption").upsert({ clinic_id: staff.clinic_id, department_id: str(f.get("department_id")), month: `${month}-01`, liters: num(f.get("liters")), recorded_by: staff.id });
  if (error) redirect(`/hygiene/mains?erreur=${msg(error.message.includes("null") || error.message.includes("check") ? "Service et volume (litres) obligatoires." : error.message)}`);
  revalidatePath("/hygiene/mains"); redirect("/hygiene/mains?ok=sha");
}
