"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { formOf } from "@/lib/specialty-forms";

const enc = encodeURIComponent;
export async function saveSpecialtyExam(code: string, formKey: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const def = formOf(code, formKey);
  const back = `/specialites/${code}?form=${formKey}`;
  if (!def) redirect(`${back}&erreur=${enc("Examen inconnu.")}`);
  const supabase = await createClient();
  let pid = str(f.get("patient_id"));
  if (!pid) {
    const { data } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
    if (!data) redirect(`${back}&erreur=${enc("Numéro de dossier introuvable.")}`);
    pid = data!.id;
  }
  const data: Record<string, string> = {};
  for (const fd of def!.fields) {
    const v = fd.type === "bool" ? (f.get(fd.k) === "on" ? "oui" : "non") : (str(f.get(fd.k)) ?? "");
    if (fd.required && fd.type !== "bool" && !v) redirect(`${back}&patient=${pid}&erreur=${enc(`Champ obligatoire : ${fd.label}`)}`);
    data[fd.k] = v;
  }
  const { data: r, error } = await supabase.rpc("specialty_exam_save", { p_patient: pid, p_visit: str(f.get("visit_id")), p_specialty: code, p_form: formKey, p: data });
  if (error) redirect(`${back}&patient=${pid}&erreur=${enc(error.message)}`);
  revalidatePath(`/specialites/${code}`);
  redirect(`/specialites/${code}/${(r as { id: string }).id}?ok=1`);
}
