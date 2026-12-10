"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const P = "/urgences/plan-blanc";
const back = (q: string): never => redirect(`${P}?${q}`);
const fail = (m: string): never => back("erreur=" + encodeURIComponent(m));

export async function saveTemporaryZone(event: string, zone: string | null, version: string | null, form: FormData) {
  await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const count = (key: string) => {
    const value = str(form.get(key));
    return value && /^\d{1,4}$/.test(value) ? Number(value) : null;
  };
  const db = await createClient();
  const { error } = await db.rpc("save_mci_temporary_zone", {
    p_event: event, p_zone: zone, p_version: version, p_name: str(form.get("name")),
    p_capacity: count("capacity"), p_occupied: count("occupied"), p_reinforcements: count("reinforcements"),
  });
  if (error) fail(error.message);
  back("ok=zone#zones");
}

export async function declare(f: FormData) {
  await requireRole(["admin", "direction", "medecin"]);
  const supabase = await createClient();
  const exp = str(f.get("expected"));
  const { error } = await supabase.rpc("declare_mci", { p_title: str(f.get("title")) ?? "", p_kind: String(f.get("kind") ?? "accident"), p_location: str(f.get("location")), p_expected: exp ? toInt(exp) : null });
  if (error) fail(error.message);
  revalidatePath("/", "layout");
  back("ok=declenche");
}

export async function registerVictim(eventId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const supabase = await createClient();
  const age = str(f.get("age"));
  const { error } = await supabase.rpc("register_mci_victim", { p_event: eventId, p_category: String(f.get("category") ?? ""), p_sex: str(f.get("sex")), p_age: age ? toInt(age) : null, p_description: str(f.get("description")) });
  if (error) fail(error.message);
  back("ok=victime");
}

export async function retriage(victimId: string, category: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("retriage_mci_victim", { p_victim: victimId, p_category: category });
  if (error) fail(error.message);
  back("ok=retri");
}

export async function recall(eventId: string, profileId: string, arrived: boolean) {
  await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("recall_staff", { p_event: eventId, p_profile: profileId, p_arrived: arrived });
  if (error) fail(error.message);
  back("ok=rappel");
}

export async function endPlan(eventId: string, f: FormData) {
  await requireRole(["admin", "direction", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_mci", { p_event: eventId, p_summary: str(f.get("summary")) ?? "" });
  if (error) fail(error.message);
  revalidatePath("/", "layout");
  back("ok=leve");
}
