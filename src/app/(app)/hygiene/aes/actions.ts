"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import type { Role } from "@/lib/types";

const ALL: Role[] = ["admin", "medecin", "infirmier", "accueil", "labo", "caisse", "pharmacie", "direction", "imagerie", "technique", "comptable", "rh", "achats", "qualite", "secretariat", "communication", "archives"];
const B = "/hygiene/aes";
const back = (error: { message: string } | null, ok: string) => { revalidatePath(B); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };

export async function declare(f: FormData) {
  const staff = await requireRole(ALL);
  const supabase = await createClient();
  const file = str(f.get("source_file"));
  let src: string | null = null;
  if (file) { const { data } = await supabase.from("patients").select("id").eq("file_number", file.toUpperCase()).maybeSingle(); src = data?.id ?? null; if (!src) back({ message: "Dossier du patient source introuvable" }, ""); }
  const at = str(f.get("occurred_at"));
  const { error } = await supabase.from("blood_exposures").insert({ clinic_id: staff.clinic_id, staff_id: staff.id, occurred_at: at ? new Date(at).toISOString() : new Date().toISOString(),
    kind: str(f.get("kind")), circumstances: str(f.get("circumstances")), device: str(f.get("device")), source_patient_id: src, source_known: !!src, first_aid: f.get("first_aid") === "on" });
  back(error && { message: error.message.includes("check") ? "Décrivez les circonstances" : error.message }, "declare");
}
export async function care(id: string, f: FormData) {
  await requireRole(["admin", "qualite", "medecin"]);
  const { error } = await (await createClient()).rpc("blood_exposure_care", { p_id: id, p_pep: str(f.get("pep")) });
  back(error, "pris_en_charge");
}
export async function followupDone(id: string) {
  await requireRole(["admin", "qualite", "medecin"]);
  const { error } = await (await createClient()).from("blood_exposure_followups").update({ done_on: new Date().toISOString().slice(0, 10) }).eq("id", id);
  back(error, "suivi");
}
export async function closeCase(id: string, f: FormData) {
  await requireRole(["admin", "qualite", "medecin"]);
  const { error } = await (await createClient()).from("blood_exposures").update({ closed_at: new Date().toISOString(), close_note: str(f.get("note")) }).eq("id", id);
  back(error, "clos");
}
export async function saveSettings(f: FormData) {
  const staff = await requireRole(["admin", "qualite", "medecin"]);
  const weeks = String(f.get("weeks") ?? "").split(/[,;\s]+/).filter(Boolean);
  if (weeks.some((w) => !/^\d{1,2}$/.test(w))) back({ message: "Suivi : nombres de semaines séparés par des virgules" }, "");
  const h = str(f.get("target_hours"));
  const { error } = await (await createClient()).from("ipc_settings").upsert({ clinic_id: staff.clinic_id, aes_target_hours: h ? Number(h) : null, aes_followup_weeks: weeks.map(Number).sort((a, b) => a - b), updated_at: new Date().toISOString() });
  back(error && { message: "Valeurs invalides" }, "reglages");
}
