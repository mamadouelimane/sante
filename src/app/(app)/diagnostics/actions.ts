"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { parseIcd } from "@/lib/icd";
import { CLINICAL } from "@/lib/types";

type Ctx = { patientId: string; visitId?: string | null; admissionId?: string | null; back: string };
const go = (back: string, q: string) => redirect(`${back}${back.includes("?") ? "&" : "?"}${q}`);

export async function addDiagnosis(ctx: Ctx, f: FormData) {
  const staff = await requireRole(CLINICAL);
  const supabase = await createClient();
  const code = parseIcd(f.get("icd"));
  const { data: icd } = code ? await supabase.from("icd10").select("code, label, notifiable").eq("code", code).maybeSingle() : { data: null };
  if (!icd) go(ctx.back, `erreur=${encodeURIComponent("Choisissez un code CIM-10 dans la liste (tapez le nom de la maladie ou le code).")}`);
  const rank = str(f.get("rank")) === "associe" ? "associe" : "principal";
  const { error } = await supabase.from("diagnoses").insert({
    clinic_id: staff.clinic_id, patient_id: ctx.patientId, visit_id: ctx.visitId ?? null, admission_id: ctx.admissionId ?? null,
    code: icd!.code, label: icd!.label, rank,
    certainty: str(f.get("certainty")) === "presume" ? "presume" : "confirme",
    chronic: f.get("chronic") === "1", note: str(f.get("note")), recorded_by: staff.id,
  });
  if (error) go(ctx.back, `erreur=${encodeURIComponent(error.message.includes("one_principal") ? "Il y a déjà un diagnostic principal : ajoutez celui-ci comme diagnostic associé." : error.message)}`);
  // le diagnostic principal d'une consultation alimente aussi le texte de la consultation
  if (ctx.visitId && rank === "principal") {
    const { data: n } = await supabase.from("opd_notes").select("diagnosis").eq("visit_id", ctx.visitId).maybeSingle();
    if (!n?.diagnosis) await supabase.from("opd_notes").upsert({ visit_id: ctx.visitId, clinic_id: staff.clinic_id, diagnosis: `${icd!.code} ${icd!.label}`, updated_by: staff.id });
  }
  revalidatePath(ctx.back.split("?")[0]);
  go(ctx.back, `ok=${icd!.notifiable ? "mdo" : "diagnostic"}`);
}

export async function setDiagnosisStatus(id: string, status: "resolu" | "errone" | "actif", back: string) {
  await requireRole(CLINICAL);
  const supabase = await createClient();
  const { error } = await supabase.from("diagnoses").update({ status, resolved_at: status === "resolu" ? new Date().toISOString() : null }).eq("id", id);
  if (error) go(back, `erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(back.split("?")[0]);
  go(back, "ok=diagnostic_maj");
}
