"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { MANUAL_ITEMS, PRE_KIND, readiness } from "@/lib/preadmission";

const R = ["admin", "medecin", "infirmier", "accueil"] as const;
const enc = encodeURIComponent;

export async function reviewPortalPreparation(id: string, revision: string) {
  await requireRole([...R]);
  const { error } = await (await createClient()).rpc("review_preadmission_portal", {
    p_id: id, p_revision: revision,
  });
  redirect(`/admissions/pre-admissions/${id}?${error ? `erreur=${enc(error.message)}` : "ok=examinee"}`);
}

export async function createPreAdmission(f: FormData) {
  await requireRole([...R]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const kind = String(f.get("kind") ?? "medecine");
  if (!patient_id) redirect("/admissions/pre-admissions?erreur=" + enc("Choisissez le patient."));
  if (!PRE_KIND[kind]) redirect(`/admissions/pre-admissions?patient=${patient_id}&erreur=${enc("Type inconnu.")}`);
  const days = str(f.get("expected_days"));
  const { data, error } = await supabase.from("pre_admissions").insert({
    patient_id, kind, planned_on: str(f.get("planned_on")), ward_id: str(f.get("ward_id")), doctor_id: str(f.get("doctor_id")),
    reason: str(f.get("reason")) ?? "", expected_days: days ? toInt(days) : null, notes: str(f.get("notes")),
  }).select("id").single();
  if (error) redirect(`/admissions/pre-admissions?patient=${patient_id}&erreur=${enc(error.message.includes("reason") ? "Indiquez le motif." : error.message)}`);
  redirect(`/admissions/pre-admissions/${data!.id}?ok=cree`);
}

export async function toggleItem(id: string, key: string, done: boolean) {
  await requireRole([...R]);
  if (!MANUAL_ITEMS.some(([k]) => k === key)) redirect(`/admissions/pre-admissions/${id}`);
  const supabase = await createClient();
  const { data: pre } = await supabase.from("pre_admissions").select("checklist, status").eq("id", id).maybeSingle();
  if (!pre) redirect("/admissions/pre-admissions");
  const checklist = { ...((pre!.checklist ?? {}) as Record<string, boolean>), [key]: done };
  const { error } = await supabase.from("pre_admissions").update({ checklist, ...(done ? {} : pre!.status === "prete" ? { status: "prevue" } : {}) }).eq("id", id);
  if (error) redirect(`/admissions/pre-admissions/${id}?erreur=${enc(error.message)}`);
  revalidatePath(`/admissions/pre-admissions/${id}`);
  redirect(`/admissions/pre-admissions/${id}`);
}

/** « Dossier prêt » seulement si tous les éléments obligatoires le sont (contrôle côté serveur). */
export async function markReady(id: string) {
  await requireRole([...R]);
  const supabase = await createClient();
  const { data: pre } = await supabase.from("pre_admissions").select("id, patient_id, kind, checklist, status").eq("id", id).maybeSingle();
  if (!pre) redirect("/admissions/pre-admissions");
  const r = await readiness(pre! as { id: string; patient_id: string; kind: string; checklist: Record<string, boolean> | null });
  if (!r.ready) redirect(`/admissions/pre-admissions/${id}?erreur=${enc(`Dossier incomplet : ${r.missing.map((m) => m.label.toLowerCase()).join(" ; ")}.`)}`);
  const { error } = await supabase.from("pre_admissions").update({ status: "prete" }).eq("id", id).eq("status", "prevue");
  if (error) redirect(`/admissions/pre-admissions/${id}?erreur=${enc(error.message)}`);
  redirect(`/admissions/pre-admissions/${id}?ok=prete`);
}

export async function cancelPreAdmission(id: string, f: FormData) {
  await requireRole([...R]);
  const supabase = await createClient();
  const { error } = await supabase.from("pre_admissions").update({ status: "annulee", cancel_reason: str(f.get("cancel_reason")) }).eq("id", id);
  if (error) redirect(`/admissions/pre-admissions/${id}?erreur=${enc(error.message)}`);
  redirect(`/admissions/pre-admissions/${id}?ok=annulee`);
}
