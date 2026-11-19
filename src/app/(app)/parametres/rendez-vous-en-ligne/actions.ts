"use server";
import { randomBytes, createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const P = "/parametres/rendez-vous-en-ligne";
const err = (m: string): never => redirect(`${P}?erreur=${encodeURIComponent(m)}`);

export async function addSlot(f: FormData) {
  await requireRole(["admin"]);
  const days = f.getAll("weekday").map(Number).filter((n) => n >= 1 && n <= 7);
  const start = String(f.get("start") ?? ""), end = String(f.get("end") ?? ""), slot = Number(f.get("slot_min") ?? 15);
  if (!f.get("doctor_id") || !days.length || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || end <= start) err("Médecin, jours et heures (fin après début) obligatoires.");
  const supabase = await createClient();
  const { error } = await supabase.from("booking_slots").insert(days.map((weekday) => ({ doctor_id: String(f.get("doctor_id")), weekday, start_time: start, end_time: end, slot_min: slot })));
  if (error) err(error.message);
  revalidatePath(P); redirect(`${P}?ok=plage`);
}
export async function toggleSlot(id: string, active: boolean) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  await supabase.from("booking_slots").update({ active }).eq("id", id);
  revalidatePath(P);
}
export async function deleteSlot(id: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  await supabase.from("booking_slots").delete().eq("id", id);
  revalidatePath(P);
}

export type UssdState = { secret?: string; error?: string } | null;
/** Code de service et clé secrète (affichée une seule fois, seule l'empreinte est gardée). */
export async function saveUssd(_s: UssdState, f: FormData): Promise<UssdState> {
  await requireRole(["admin"]);
  const code = String(f.get("service_code") ?? "").trim();
  if (!/^\*[0-9*]{2,20}#$/.test(code)) return { error: "Code de service au format *123*45#" };
  const renew = f.get("renew") === "on";
  const secret = renew ? randomBytes(24).toString("base64url") : null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ussd", { p_code: code, p_secret_hash: secret ? createHash("sha256").update(secret).digest("hex") : null, p_active: f.get("active") === "on" });
  if (error) return { error: error.message.includes("duplicate") ? "Ce code de service est déjà utilisé" : error.message };
  revalidatePath(P);
  return secret ? { secret } : {};
}
