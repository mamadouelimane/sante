"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { TOOTH_STATUS } from "@/lib/dental";

export async function recordTooth(code: string, file: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const back = (q: string) => redirect(`/services-cliniques/${code}/odontogramme?dossier=${encodeURIComponent(file)}&${q}`);
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", file).maybeSingle();
  if (!p) back("erreur=Dossier introuvable");
  const teeth = String(f.get("teeth") ?? "").split(/[\s,;]+/).filter(Boolean).map(Number);
  const status = String(f.get("status") ?? "");
  if (!teeth.length || teeth.some((t) => !Number.isInteger(t))) back(`erreur=${encodeURIComponent("Indiquez le ou les numéros de dent (ex. 16, 26).")}`);
  if (!TOOTH_STATUS[status]) back("erreur=État inconnu");
  const { error } = await supabase.from("dental_findings").insert(teeth.map((tooth) => ({ clinic_id: staff.clinic_id, patient_id: p!.id, tooth, status, note: str(f.get("note")), recorded_by: staff.id })));
  if (error) back(`erreur=${encodeURIComponent(error.message.includes("check") ? "Numéro de dent invalide (numérotation FDI : 11 à 48, dents de lait 51 à 85)." : error.message)}`);
  back(`ok=${teeth.length}`);
}
