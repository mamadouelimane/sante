"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { CHECKLIST, type Phase } from "@/lib/checklist";

const ROLES = ["admin", "medecin", "infirmier"] as const;
const enc = encodeURIComponent;
const friendly = (m: string) => (m.includes("salle est déjà occupée") ? "La salle est déjà occupée sur ce créneau." : m);

export async function createTheatre(f: FormData) {
  const staff = await requireRole(["admin"]);
  const name = str(f.get("name"));
  if (!name || name.length > 120) redirect(`/bloc?erreur=${enc("Indiquez un nom de salle de 1 à 120 caractères.")}`);
  const supabase = await createClient();
  const { error } = await supabase.from("theatres").insert({ clinic_id: staff.clinic_id, name });
  if (error) redirect(`/bloc?erreur=${enc(error.code === "23505" ? "Une salle porte déjà ce nom." : error.message)}`);
  revalidatePath("/bloc");
  redirect("/bloc?ok=salle");
}

export async function scheduleSurgery(f: FormData) {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const date = str(f.get("date")), time = str(f.get("time"));
  const back = (m: string): never => redirect(`/bloc?jour=${date ?? ""}${patient_id ? `&patient=${patient_id}` : ""}&erreur=${enc(m)}`);
  if (!patient_id || !date || !time || !str(f.get("procedure"))) back("Patient, intervention, date et heure sont obligatoires.");
  const { data: adm } = await supabase.from("admissions").select("id").eq("patient_id", patient_id!).eq("status", "en_cours").maybeSingle();
  const { data, error } = await supabase.from("surgeries").insert({
    clinic_id: staff.clinic_id, patient_id, admission_id: adm?.id ?? null, theatre_id: str(f.get("theatre_id")),
    surgeon_id: str(f.get("surgeon_id")), anesthetist: str(f.get("anesthetist")), procedure: str(f.get("procedure")),
    urgency: f.get("urgency") === "urgente" ? "urgente" : "programmee",
    scheduled_at: new Date(`${date}T${time}:00`).toISOString(), duration_min: toInt(f.get("duration"), 60),
    anesthesia: str(f.get("anesthesia")), asa: toInt(f.get("asa"), 0) || null, created_by: staff.id,
  }).select("id").single();
  if (error) back(friendly(error.message));
  const wl = str(f.get("waitlist_id"));
  if (wl) await supabase.rpc("link_waitlist", { p_id: wl, p_surgery: data!.id });
  revalidatePath("/bloc");
  redirect(`/bloc/${data!.id}?ok=programmee`);
}

export async function checkPhase(id: string, phase: Phase, f: FormData) {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const items = CHECKLIST[phase].items;
  const ticked = items.filter((_, i) => f.get(`item_${i}`) === "1");
  if (ticked.length !== items.length) redirect(`/bloc/${id}?erreur=${enc(`« ${CHECKLIST[phase].label} » : tous les points doivent être vérifiés (${ticked.length}/${items.length}).`)}`);
  const { data: s } = await supabase.from("surgeries").select("checklist").eq("id", id).single();
  const checklist = { ...(s?.checklist ?? {}), [phase]: { done: true, by: staff.full_name, at: new Date().toISOString(), note: str(f.get("note")) } };
  const { error } = await supabase.from("surgeries").update({ checklist }).eq("id", id);
  revalidatePath(`/bloc/${id}`);
  redirect(`/bloc/${id}${error ? `?erreur=${enc(error.message)}` : "?ok=check"}`);
}

export async function setSurgeryStatus(id: string, status: "en_cours" | "terminee" | "annulee", f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const patch: Record<string, unknown> = { status };
  if (status === "terminee") { patch.report = str(f.get("report")); patch.complications = str(f.get("complications")); }
  if (status === "annulee") patch.cancel_reason = str(f.get("reason"));
  const previous = status === "terminee" ? "en_cours" : "programmee";
  const { data, error } = await supabase.from("surgeries").update(patch).eq("id", id)
    .eq("status", previous).select("id").maybeSingle();
  revalidatePath("/bloc");
  redirect(`/bloc/${id}${error || !data ? `?erreur=${enc(error ? friendly(error.message) : "L’état de l’intervention a changé. Rechargez la page.")}` : `?ok=${status}`}`);
}

/** Tarif de l'intervention (acte du catalogue, prix ajustable) : repris à la facturation du séjour ou des soins externes. */
export async function setSurgeryPrice(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const price = String(f.get("price") ?? "").replace(/\s/g, "");
  const { error } = await supabase.rpc("set_surgery_price", { p_surgery: id, p_act: str(f.get("act")), p_price: price ? Math.round(Number(price)) : null });
  redirect(`/bloc/${id}?${error ? `erreur=${enc(error.message)}` : "ok=tarif"}`);
}
