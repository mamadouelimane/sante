"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, todayISO } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const back = (q: string) => redirect(`/maintenance/energie?${q}`);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(/\s/g, "").replace(",", "."); return s === "" ? null : Number(s); };
const KINDS = ["electricite", "eau", "carburant", "oxygene", "gaz", "autre"];

export async function addMeter(f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const kind = String(f.get("kind") ?? "");
  if (!KINDS.includes(kind)) back(`erreur=${msg("Type de compteur inconnu.")}`);
  const cost = num(f.get("unit_cost"));
  const { error } = await supabase.from("utility_meters").insert({ clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", kind, unit: str(f.get("unit")) ?? "", mode: f.get("mode") === "quantite" ? "quantite" : "index", unit_cost: cost !== null && Number.isFinite(cost) && cost >= 0 ? cost : null, location: str(f.get("location")) });
  if (error) back(`erreur=${msg(error.message.includes("check") ? "Nom et unité obligatoires." : error.message)}`);
  revalidatePath("/maintenance/energie");
  back("ok=compteur");
}

export async function addReading(meterId: string, f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const v = num(f.get("value")), d = String(f.get("read_on") ?? "");
  if (v === null || !Number.isFinite(v) || v < 0) back(`erreur=${msg("Valeur du relevé invalide.")}#m-${meterId}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > todayISO()) back(`erreur=${msg("Date du relevé invalide.")}`);
  const { error } = await supabase.from("meter_readings").insert({ clinic_id: staff.clinic_id, meter_id: meterId, read_on: d, value: v, note: str(f.get("note")) });
  if (error) back(`erreur=${msg(error.code === "23505" ? "Un relevé existe déjà à cette date pour ce compteur." : error.message)}`);
  revalidatePath("/maintenance/energie");
  back("ok=releve");
}

export async function startOutage(f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const { data: open } = await supabase.from("power_outages").select("id").is("ended_at", null).limit(1);
  if ((open ?? []).length) back(`erreur=${msg("Une coupure est déjà en cours : terminez-la d'abord.")}`);
  const g = f.get("generator_started");
  const delay = num(f.get("generator_delay_s"));
  const { error } = await supabase.from("power_outages").insert({ clinic_id: staff.clinic_id, started_at: new Date().toISOString(), scope: f.get("scope") === "partielle" ? "partielle" : "general",
    generator_started: g === "oui" ? true : g === "non" ? false : null, generator_delay_s: g === "oui" && delay !== null && delay >= 0 ? Math.round(delay) : null, cause: str(f.get("cause")) });
  if (error) back(`erreur=${msg(error.message)}`);
  revalidatePath("/maintenance/energie");
  back("ok=coupure");
}

export async function endOutage(id: string, f: FormData) {
  await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const { error } = await supabase.from("power_outages").update({ ended_at: new Date().toISOString(), notes: str(f.get("notes")) }).eq("id", id).is("ended_at", null);
  if (error) back(`erreur=${msg(error.message)}`);
  revalidatePath("/maintenance/energie");
  back("ok=retour");
}
