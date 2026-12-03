"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const B = "/sante-mentale/soins-sans-consentement";
const back = (error: { message: string } | null, ok: string) => { revalidatePath(B); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };
const iso = (v: FormDataEntryValue | null) => { const s = str(v); return s ? new Date(s).toISOString() : null; };

export async function saveType(f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const hours = String(f.get("hours") ?? "").split(/[,;\s]+/).filter(Boolean);
  if (hours.some((h) => !/^\d{1,4}$/.test(h))) back({ message: "Échéances : nombres d'heures séparés par des virgules" }, "");
  const rd = str(f.get("renewal_days"));
  const { error } = await (await createClient()).from("mh_measure_types").insert({ clinic_id: staff.clinic_id, name: str(f.get("name")), certificate_hours: hours.map(Number).sort((a, b) => a - b), renewal_days: rd ? Number(rd) : null });
  back(error && { message: error.message.includes("unique") ? "Ce type existe déjà" : "Valeurs invalides" }, "type");
}
export async function openMeasure(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!p) back({ message: "Dossier introuvable" }, "");
  const { error } = await supabase.rpc("mh_measure_open", { p_patient: p!.id, p_type: str(f.get("type_id")), p_requester: str(f.get("requester")), p_reason: str(f.get("reason")) ?? "" });
  back(error, "mesure");
}
export async function writeCertificate(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("mh_certificate_write", { p_cert: id, p_summary: str(f.get("summary")) });
  back(error, "certificat");
}
export async function startLeave(measure: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).from("mh_leaves").insert({ clinic_id: staff.clinic_id, measure_id: measure, back_planned: iso(f.get("back_planned")), companion: str(f.get("companion")) });
  back(error && { message: "Heure de retour invalide" }, "sortie");
}
export async function endLeave(id: string) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).from("mh_leaves").update({ back_at: new Date().toISOString() }).eq("id", id).is("back_at", null);
  back(error, "retour");
}
export async function endMeasure(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const reason = str(f.get("end_reason"));
  if (!reason) back({ message: "Motif de la levée obligatoire" }, "");
  const { error } = await (await createClient()).from("mh_measures").update({ ended_at: new Date().toISOString(), end_reason: reason }).eq("id", id).is("ended_at", null);
  back(error, "levee");
}
