"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, todayISO, toInt } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const back = (p: string, e?: string) => redirect(e ? `${p}${p.includes("?") ? "&" : "?"}erreur=${msg(e)}` : `${p}${p.includes("?") ? "&" : "?"}ok=1`);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function addLog(f: FormData) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil", "qualite", "technique", "communication"]);
  const supabase = await createClient();
  const event = str(f.get("event_id")), drill = str(f.get("drill_id"));
  const path = drill ? `/urgences/crise/exercices/${drill}` : "/urgences/crise";
  const { error } = await supabase.from("crisis_log").insert({ clinic_id: staff.clinic_id, event_id: event, drill_id: drill, kind: String(f.get("kind") ?? "info"), entry: str(f.get("entry")) ?? "" });
  if (error) back(path, error.message.includes("check") ? "Le texte de la main courante est vide." : error.message);
  revalidatePath(path); back(path);
}
export async function saveCard(f: FormData) {
  const staff = await requireRole(["admin", "direction", "qualite"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { crisis_kind: String(f.get("crisis_kind") ?? "afflux"), role_name: str(f.get("role_name")) ?? "", title: str(f.get("title")) ?? "", steps: str(f.get("steps")) ?? "", phone: str(f.get("phone")), updated_at: new Date().toISOString() };
  const { error } = id ? await supabase.from("crisis_cards").update(row).eq("id", id) : await supabase.from("crisis_cards").insert({ ...row, clinic_id: staff.clinic_id, sort: 100 });
  if (error) back("/urgences/crise?vue=fiches", "Fonction, titre et conduite à tenir obligatoires.");
  revalidatePath("/urgences/crise"); back("/urgences/crise?vue=fiches");
}
export async function addDrill(f: FormData) {
  const staff = await requireRole(["admin", "direction", "qualite"]);
  const supabase = await createClient();
  const d = String(f.get("drill_date") ?? "");
  const { error } = await supabase.from("crisis_drills").insert({ clinic_id: staff.clinic_id, drill_date: ISO.test(d) ? d : null, crisis_kind: String(f.get("crisis_kind")), format: String(f.get("format")), scenario: str(f.get("scenario")) ?? "" });
  if (error) back("/urgences/crise?vue=exercices", "Date et scénario obligatoires.");
  revalidatePath("/urgences/crise"); back("/urgences/crise?vue=exercices");
}
export async function debriefDrill(id: string, f: FormData) {
  await requireRole(["admin", "direction", "qualite"]);
  const supabase = await createClient();
  const n = (k: string) => (String(f.get(k) ?? "") === "" ? null : toInt(f.get(k), 0));
  const { error } = await supabase.from("crisis_drills").update({ status: String(f.get("status") ?? "realise"), participants: n("participants"), recall_minutes: n("recall_minutes"), strengths: str(f.get("strengths")), improvements: str(f.get("improvements")) }).eq("id", id);
  if (error) back(`/urgences/crise/exercices/${id}`, error.message);
  revalidatePath(`/urgences/crise/exercices/${id}`); back(`/urgences/crise/exercices/${id}`);
}
export async function saveSupply(f: FormData) {
  const staff = await requireRole(["admin", "direction", "qualite"]);
  const supabase = await createClient();
  const e = String(f.get("expires_on") ?? "");
  const { error } = await supabase.from("crisis_supplies").insert({ clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", location: str(f.get("location")), quantity: toInt(f.get("quantity"), 0), target: toInt(f.get("target"), 0), expires_on: ISO.test(e) ? e : null, check_every_days: toInt(f.get("check_every_days"), 90) });
  if (error) back("/urgences/crise?vue=materiel", "Désignation obligatoire, quantités positives.");
  revalidatePath("/urgences/crise"); back("/urgences/crise?vue=materiel");
}
export async function checkSupply(id: string, f: FormData) {
  await requireRole(["admin", "direction", "qualite", "infirmier", "technique", "pharmacie"]);
  const supabase = await createClient();
  const e = String(f.get("expires_on") ?? "");
  const { data, error } = await supabase.from("crisis_supplies").update({ quantity: toInt(f.get("quantity"), 0), expires_on: ISO.test(e) ? e : null, checked_on: todayISO() }).eq("id", id).select("id");
  if (error || !data?.length) back("/urgences/crise?vue=materiel", error?.message ?? "Droits insuffisants.");
  revalidatePath("/urgences/crise"); back("/urgences/crise?vue=materiel");
}
