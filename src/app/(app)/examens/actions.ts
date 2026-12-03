"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { afterSave } from "@/lib/retour";

const enc = encodeURIComponent;
const ROLES = ["admin", "medecin", "infirmier"] as const;

/**
 * Panier d'examens : analyses et imagerie demandées en une fois (une demande d'analyses regroupant les tests choisis,
 * une demande d'imagerie par examen). Tout est vérifié avant la première écriture, pour ne pas créer une demande à moitié.
 * Le panier peut être enregistré comme bilan type.
 */
export async function requestExams(_prev: { error?: string } | null, f: FormData): Promise<{ error?: string }> {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const patient = str(f.get("patient_id"));
  // erreurs de saisie : affichées dans le panier, sans rechargement (les examens cochés sont conservés)
  if (!patient) return { error: "Patient manquant." };
  const labIds = [...new Set(f.getAll("lab_test").map(String).filter(Boolean))];
  const imgIds = [...new Set(f.getAll("imaging_exam").map(String).filter(Boolean))];
  if (!labIds.length && !imgIds.length) return { error: "Le panier est vide : choisissez au moins une analyse ou un examen d'imagerie." };
  const urgent = f.get("urgency") === "urgente";
  const info = String(f.get("clinical_info") ?? "").trim();
  const pregnancy = ["non", "oui", "inconnue"].includes(String(f.get("pregnancy"))) ? String(f.get("pregnancy")) : "na";
  if (imgIds.length && info.length < 10) return { error: "Renseignements cliniques obligatoires pour l'imagerie (10 caractères au moins) : ils justifient l'examen." };
  const [{ data: tests }, { data: exams }, { data: p }] = await Promise.all([
    labIds.length ? supabase.from("lab_tests").select("id, name, price, parameters").in("id", labIds).eq("active", true) : Promise.resolve({ data: [] }),
    imgIds.length ? supabase.from("imaging_exams").select("id, name, modality, price").in("id", imgIds).eq("active", true) : Promise.resolve({ data: [] }),
    supabase.from("patients").select("id, sex, birth_date").eq("id", patient!).maybeSingle(),
  ]);
  if (!p) return { error: "Patient introuvable." };
  if ((tests ?? []).length !== labIds.length || (exams ?? []).length !== imgIds.length) return { error: "Un examen du panier n'est plus au catalogue : rechargez le panier." };
  const age = p!.birth_date ? (Date.now() - +new Date(p!.birth_date)) / 31_557_600_000 : null;
  if (imgIds.length && p!.sex === "F" && age !== null && age >= 12 && age <= 50 && pregnancy === "na") return { error: "Grossesse possible ? Réponse obligatoire pour un examen irradiant chez une femme de 12 à 50 ans." };
  const { data: adm } = await supabase.from("admissions").select("id").eq("patient_id", patient!).eq("status", "en_cours").maybeSingle();

  if (tests?.length) {
    const { data: order, error } = await supabase.from("lab_orders")
      .insert({ clinic_id: staff.clinic_id, patient_id: patient, doctor_id: staff.id, urgency: urgent ? "urgent" : "routine", pregnant: pregnancy === "oui" })
      .select("id").single();
    if (error) return { error: error.message };
    const { error: e2 } = await supabase.from("lab_order_items").insert(tests.map((t) => ({ order_id: order!.id, clinic_id: staff.clinic_id, test_id: t.id, test_name: t.name, price: t.price, parameters: t.parameters })));
    if (e2) { await supabase.from("lab_orders").delete().eq("id", order!.id); return { error: e2.message }; }
  }
  if (exams?.length) {
    const { error } = await supabase.from("imaging_orders").insert(exams.map((e) => ({
      clinic_id: staff.clinic_id, patient_id: patient, admission_id: adm?.id ?? null, exam_id: e.id, exam_name: e.name, modality: e.modality, price: e.price,
      urgency: urgent ? "urgente" : "normale", clinical_info: info, question: str(f.get("question")), pregnancy, requested_by: staff.id,
    })));
    if (error) redirect(`/patients/${patient}?erreur=${enc(`Analyses demandées, mais l'imagerie a été refusée : ${error.message}`)}`);
  }
  const setName = str(f.get("set_name"));
  let ok = "examens";
  if (setName) {
    const { error } = await supabase.from("order_sets").insert({ name: setName, lab_test_ids: labIds, imaging_exam_ids: imgIds });
    ok = error ? "examens_sans_bilan" : "examens_bilan";
  }
  revalidatePath(`/patients/${patient}`);
  redirect(afterSave(f, patient!, ok, `/patients/${patient}?ok=${ok}`));
}
