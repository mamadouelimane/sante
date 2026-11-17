"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { QUALITY } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

export async function declareIncident(f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const d = date(f.get("date"));
  const now = new Date().toISOString();
  // sans heure saisie : l'heure actuelle pour un événement du jour, midi sinon
  const t = /^\d{2}:\d{2}$/.test(String(f.get("time") ?? "")) ? String(f.get("time")) : d === now.slice(0, 10) ? now.slice(11, 16) : "12:00";
  if (!d) redirect(`/qualite/declarer?erreur=${msg("Indiquez la date de l'événement.")}`);
  let patient: string | null = null;
  const file = str(f.get("file_number"));
  if (file) {
    const { data: p } = await supabase.from("patients").select("id").eq("file_number", file).maybeSingle();
    if (!p) redirect(`/qualite/declarer?erreur=${msg(`Aucun patient avec le dossier ${file}.`)}`);
    patient = p!.id;
  }
  const { data, error } = await supabase.rpc("declare_incident", {
    p_category: String(f.get("category") ?? "autre"), p_severity: Number(f.get("severity") ?? 1),
    p_occurred: new Date(`${d}T${t}:00Z`).toISOString(), p_department: str(f.get("department_id")), p_patient: patient,
    p_location: str(f.get("location")) ?? "", p_description: str(f.get("description")) ?? "", p_actions: str(f.get("immediate_actions")) ?? "",
    p_anonymous: f.get("anonymous") === "1", p_site: str(f.get("infection_site")) ?? "", p_germ: str(f.get("germ")) ?? "", p_bmr: f.get("multiresistant") === "1",
  });
  if (error) redirect(`/qualite/declarer?erreur=${msg(error.message)}`);
  redirect(f.get("anonymous") === "1" ? `/qualite/declarer?ok=anonyme` : `/qualite/evenements/${data}?ok=declare`);
}

export async function analyseIncident(id: string, f: FormData) {
  await requireRole(QUALITY);
  const supabase = await createClient();
  const status = String(f.get("status") ?? "en_analyse");
  const { error } = await supabase.from("incidents").update({
    status: ["declare", "en_analyse", "actions"].includes(status) ? status : "en_analyse",
    avoidable: ["oui", "non", "indetermine"].includes(String(f.get("avoidable"))) ? String(f.get("avoidable")) : null,
    root_causes: f.getAll("root_causes").map(String), analysis: str(f.get("analysis")),
  }).eq("id", id);
  if (error) redirect(`/qualite/evenements/${id}?erreur=${msg(error.message)}`);
  redirect(`/qualite/evenements/${id}?ok=analyse`);
}

export async function closeIncident(id: string, outcome: "clos" | "classe", f: FormData) {
  await requireRole(QUALITY);
  const supabase = await createClient();
  const { error } = await supabase.from("incidents").update({ status: outcome, closing_note: str(f.get("closing_note")) }).eq("id", id);
  if (error) redirect(`/qualite/evenements/${id}?erreur=${msg(error.message)}`);
  redirect(`/qualite/evenements/${id}?ok=${outcome}`);
}

export async function addAction(id: string, f: FormData) {
  const staff = await requireRole(QUALITY);
  const supabase = await createClient();
  const title = str(f.get("title"));
  if (!title) redirect(`/qualite/evenements/${id}?erreur=${msg("Intitulé de l'action obligatoire.")}`);
  const { error } = await supabase.from("corrective_actions").insert({ clinic_id: staff.clinic_id, incident_id: id, title, owner_id: str(f.get("owner_id")), due_date: date(f.get("due_date")) });
  if (error) redirect(`/qualite/evenements/${id}?erreur=${msg(error.message)}`);
  redirect(`/qualite/evenements/${id}?ok=action`);
}

export async function updateAction(action: string, back: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const status = String(f.get("status") ?? "");
  const { data, error } = await supabase.from("corrective_actions").update({
    status: ["a_faire", "en_cours", "fait", "abandonne"].includes(status) ? status : "en_cours", evaluation: str(f.get("evaluation")),
  }).eq("id", action).select("id");
  if (error || !data?.length) redirect(`${back}?erreur=${msg(error?.message ?? "Action introuvable ou non modifiable.")}`);
  revalidatePath(back);
  redirect(`${back}?ok=action_maj`);
}
