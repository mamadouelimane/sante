"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const back = (q: string): never => redirect(`/parametres/supervision?${q}`);
const STATUSES = ["prevu", "enquete", "identifie", "surveillance", "resolu"];

/** Publication d'un incident sur la page d'état (opérateurs de la plateforme uniquement, contrôlé en base). */
export async function createIncident(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const status = STATUSES.includes(String(f.get("status"))) ? String(f.get("status")) : "enquete";
  const startedAt = str(f.get("started_at"));
  const { data, error } = await supabase.from("platform_incidents").insert({
    title: str(f.get("title")), severity: str(f.get("severity")) ?? "mineur", status,
    components: f.getAll("components").map(String), started_at: startedAt ? new Date(startedAt).toISOString() : undefined,
  }).select("id").single();
  if (error) back(`erreur=${encodeURIComponent(error.message.includes("row-level") ? "Réservé aux opérateurs de la plateforme." : error.message)}`);
  await supabase.from("platform_incident_updates").insert({ incident_id: data!.id, status, message: str(f.get("message")) ?? "Incident en cours d'analyse." });
  revalidatePath("/etat");
  back("ok=incident");
}

export async function addIncidentUpdate(id: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const status = String(f.get("status"));
  if (!STATUSES.includes(status)) back("erreur=Statut inconnu.");
  const { error } = await supabase.from("platform_incident_updates").insert({ incident_id: id, status, message: str(f.get("message")) });
  if (error) back(`erreur=${encodeURIComponent(error.message.includes("row-level") ? "Réservé aux opérateurs de la plateforme." : error.message)}`);
  revalidatePath("/etat");
  back("ok=maj");
}
