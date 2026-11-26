"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, todayISO } from "@/lib/format";
import { CLINICAL, FRONT } from "@/lib/types";
import { VISIT_TYPE } from "@/lib/tariffs";

const VISIT_TYPES = Object.keys(VISIT_TYPE);

export async function addToQueue(patientId: string, f?: FormData) {
  const staff = await requireRole(FRONT);
  const supabase = await createClient();
  const { data: existing } = await supabase.from("opd_visits").select("id")
    .eq("patient_id", patientId).eq("visit_date", todayISO()).in("status", ["attente", "en_cours"]).maybeSingle();
  if (existing) redirect("/opd?ok=deja");
  const { error } = await supabase.from("opd_visits").insert({
    clinic_id: staff.clinic_id,
    patient_id: patientId,
    doctor_id: str(f?.get("doctor_id") ?? null),
    department_id: str(f?.get("department_id") ?? null),
    reason: str(f?.get("reason") ?? null),
    ...(VISIT_TYPES.includes(String(f?.get("visit_type") ?? "")) ? { visit_type: String(f?.get("visit_type")) } : {}),
  });
  if (error) redirect(`/opd?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/opd");
  redirect("/opd?ok=ajoute");
}

export async function callPatient(visitId: string) {
  const staff = await requireRole(CLINICAL);
  const supabase = await createClient();
  const patch: Record<string, unknown> = { status: "en_cours", started_at: new Date().toISOString() };
  if (staff.role === "medecin") patch.doctor_id = staff.id;
  const { data: called } = await supabase.from("opd_visits").update(patch).eq("id", visitId).eq("status", "attente").select("id");
  // annonce sur l'écran de la salle d'attente (n° de passage → salle du soignant)
  if ((called ?? []).length) await supabase.rpc("announce_visit", { p_visit: visitId });
  redirect(`/opd/${visitId}`);
}

export async function cancelVisit(visitId: string) {
  await requireRole(FRONT);
  const supabase = await createClient();
  await supabase.from("opd_visits").update({ status: "annulee" }).eq("id", visitId);
  revalidatePath("/opd");
  redirect("/opd");
}

export async function saveConsultation(visitId: string, f: FormData) {
  const staff = await requireRole(CLINICAL);
  const supabase = await createClient();
  const vitals = Object.fromEntries(
    ["ta", "temperature", "pouls", "poids", "taille", "spo2", "glycemie"].map((k) => [k, str(f.get(`v_${k}`))]).filter(([, v]) => v)
  );
  const { error } = await supabase.from("opd_notes").upsert({
    visit_id: visitId,
    clinic_id: staff.clinic_id,
    vitals,
    notes: str(f.get("notes")),
    diagnosis: str(f.get("diagnosis")),
    prescription: str(f.get("prescription")),
    updated_by: staff.id,
  });
  if (error) redirect(`/opd/${visitId}?erreur=${encodeURIComponent(error.message)}`);

  const testIds = f.getAll("lab_test").map(String).filter(Boolean);
  if (testIds.length) {
    const { data: visit } = await supabase.from("opd_visits").select("patient_id").eq("id", visitId).single();
    const { data: tests } = await supabase.from("lab_tests").select("id, name, price, parameters").in("id", testIds);
    const { data: order, error: e2 } = await supabase.from("lab_orders")
      .insert({ clinic_id: staff.clinic_id, patient_id: visit!.patient_id, visit_id: visitId, doctor_id: staff.id })
      .select("id").single();
    if (e2) redirect(`/opd/${visitId}?erreur=${encodeURIComponent(e2.message)}`);
    await supabase.from("lab_order_items").insert(
      (tests ?? []).map((t) => ({ order_id: order.id, clinic_id: staff.clinic_id, test_id: t.id, test_name: t.name, price: t.price, parameters: t.parameters }))
    );
  }

  if (f.get("finish") === "1") {
    const [{ count }, { data: clinic }] = await Promise.all([
      supabase.from("diagnoses").select("id", { count: "exact", head: true }).eq("visit_id", visitId).eq("rank", "principal").neq("status", "errone"),
      supabase.from("clinics").select("require_icd").eq("id", staff.clinic_id).maybeSingle(),
    ]);
    if (clinic?.require_icd !== false && !count) {
      redirect(`/opd/${visitId}?erreur=${encodeURIComponent("Consultation enregistrée. Pour la terminer, ajoutez le diagnostic principal codé (CIM-10).")}`);
    }
    const { data: v } = await supabase.from("opd_visits")
      .update({ status: "terminee", ended_at: new Date().toISOString() }).eq("id", visitId)
      .select("appointment_id").single();
    if (v?.appointment_id) await supabase.from("appointments").update({ status: "vu" }).eq("id", v.appointment_id);
    redirect(`/opd?ok=terminee`);
  }
  revalidatePath(`/opd/${visitId}`);
  redirect(`/opd/${visitId}?ok=${testIds.length ? "examens" : "enregistre"}`);
}
