"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const MGR = ["admin", "direction", "technique"] as const;
const ok = (p: string) => { revalidatePath(p.split("?")[0]); redirect(`${p}${p.includes("?") ? "&" : "?"}ok=1`); };
const ko = (p: string, e: string) => redirect(`${p}${p.includes("?") ? "&" : "?"}erreur=${msg(e)}`);

export async function addGuard(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("security_guards").insert({ clinic_id: s.clinic_id, full_name: str(f.get("full_name")) ?? "", company: str(f.get("company")), phone: str(f.get("phone")), card_number: str(f.get("card_number")) });
  if (error) ko("/surete", "Nom de l'agent obligatoire."); ok("/surete");
}
export async function addPost(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("security_posts").insert({ clinic_id: s.clinic_id, name: str(f.get("name")) ?? "", location: str(f.get("location")), checkpoints: str(f.get("checkpoints")) });
  if (error) ko("/surete", "Nom du poste obligatoire."); ok("/surete");
}
export async function addShift(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("security_shifts").insert({ clinic_id: s.clinic_id, shift_date: String(f.get("shift_date")), period: String(f.get("period")), post_id: String(f.get("post_id")), guard_id: String(f.get("guard_id")) });
  if (error) ko("/surete", error.code === "23505" ? "Cet agent est déjà affecté sur cette vacation." : "Date, poste et agent obligatoires."); ok("/surete");
}
export async function addRound(f: FormData) {
  const s = await requireRole([...MGR, "accueil"]); const db = await createClient();
  const { error } = await db.from("security_rounds").insert({ clinic_id: s.clinic_id, post_id: str(f.get("post_id")), guard_id: str(f.get("guard_id")), checked: str(f.get("checked")), anomalies: str(f.get("anomalies")) });
  if (error) ko("/surete", error.message); ok("/surete");
}
export async function declareIncident(f: FormData) {
  const s = await getStaff(); const db = await createClient();
  const when = String(f.get("occurred_at") ?? "");
  const { data, error } = await db.from("security_incidents").insert({ clinic_id: s.clinic_id, occurred_at: when ? new Date(when).toISOString() : new Date().toISOString(), location: str(f.get("location")) ?? "", kind: String(f.get("kind") ?? "autre"), severity: String(f.get("severity") ?? "mineur"), description: str(f.get("description")) ?? "", persons: str(f.get("persons")), staff_victim: f.get("staff_victim") === "on", injured: f.get("injured") === "on", police_called: f.get("police_called") === "on", declared_by: s.id }).select("number").single();
  if (error) ko("/surete/declarer", "Lieu et description obligatoires.");
  redirect(`/surete/declarer?numero=${data!.number}`);
}
export async function updateIncident(id: string, f: FormData) {
  await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("security_incidents").update({ severity: String(f.get("severity")), follow_up: str(f.get("follow_up")), police_called: f.get("police_called") === "on", status: f.get("close") === "on" ? "clos" : "ouvert" }).eq("id", id);
  if (error) ko(`/surete/incidents/${id}`, error.message.split("\n")[0]); ok(`/surete/incidents/${id}`);
}
export async function addZone(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("access_zones").insert({ clinic_id: s.clinic_id, name: str(f.get("name")) ?? "", restricted: f.get("restricted") === "on", notes: str(f.get("notes")) });
  if (error) ko("/surete/acces", "Nom de la zone obligatoire."); ok("/surete/acces");
}
export async function addBadge(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const v = String(f.get("valid_until") ?? "");
  const { error } = await db.from("access_badges").insert({ clinic_id: s.clinic_id, number: str(f.get("number")) ?? "", holder_name: str(f.get("holder_name")) ?? "", holder_kind: String(f.get("holder_kind") ?? "personnel"), zone_ids: f.getAll("zone_ids").map(String), valid_until: /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null });
  if (error) ko("/surete/acces", error.code === "23505" ? "Ce numéro de badge existe déjà." : "Numéro et titulaire obligatoires."); ok("/surete/acces");
}
export async function setBadgeStatus(id: string, status: "actif" | "perdu" | "desactive") {
  await requireRole([...MGR]); const db = await createClient();
  await db.from("access_badges").update({ status }).eq("id", id); ok("/surete/acces");
}
export async function logAccess(f: FormData) {
  const s = await requireRole([...MGR, "accueil"]); const db = await createClient();
  const number = str(f.get("badge"));
  let badge: string | null = null;
  if (number) { const { data } = await db.from("access_badges").select("id").eq("number", number).maybeSingle(); if (!data) ko("/surete/acces", `Badge ${number} inconnu.`); badge = data!.id; }
  const { data, error } = await db.from("zone_access_log").insert({ clinic_id: s.clinic_id, zone_id: String(f.get("zone_id")), badge_id: badge, person: str(f.get("person")) ?? "", direction: String(f.get("direction") ?? "entree"), reason: str(f.get("reason")), authorized: false }).select("authorized").single();
  if (error) ko("/surete/acces", "Zone et personne (ou badge) obligatoires.");
  revalidatePath("/surete/acces"); redirect(`/surete/acces?${data!.authorized ? "ok=1" : "refus=1"}`);
}
