"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const ROLES = ["admin", "medecin", "infirmier", "accueil", "imagerie", "labo", "technique"] as const;

export async function requestTransport(f: FormData) {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const file = str(f.get("file_number"));
  const { data: p } = file ? await supabase.from("patients").select("id").eq("file_number", file).maybeSingle() : { data: null };
  if (!p) redirect(`/brancardage?erreur=${msg("Dossier patient introuvable.")}`);
  const when = String(f.get("scheduled_for") ?? "");
  const { error } = await supabase.from("porter_requests").insert({ clinic_id: staff.clinic_id, patient_id: p!.id, from_location: str(f.get("from_location")) ?? "", to_location: str(f.get("to_location")) ?? "",
    mode: String(f.get("mode") ?? "fauteuil"), priority: String(f.get("priority") ?? "normale"), scheduled_for: when ? new Date(when).toISOString() : null,
    isolation: f.get("isolation") === "on", oxygen: f.get("oxygen") === "on", notes: str(f.get("notes")), requested_by: staff.id });
  if (error) redirect(`/brancardage?erreur=${msg(error.message.includes("check") ? "Lieux de départ et d'arrivée obligatoires ; heure obligatoire pour un transport programmé." : error.message)}`);
  revalidatePath("/brancardage"); redirect("/brancardage?ok=demande");
}
export async function advanceTransport(id: string, status: "prise_en_charge" | "arrivee") {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.from("porter_requests").update({ status }).eq("id", id);
  if (error) redirect(`/brancardage?erreur=${msg(error.message)}`);
  revalidatePath("/brancardage"); redirect(`/brancardage?ok=${status}`);
}
export async function cancelTransport(id: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  const { error } = await supabase.from("porter_requests").update({ status: "annulee", cancel_reason: str(f.get("cancel_reason")) }).eq("id", id);
  if (error) redirect(`/brancardage?erreur=${msg(error.message.includes("check") ? "Motif d'annulation obligatoire." : error.message)}`);
  revalidatePath("/brancardage"); redirect("/brancardage?ok=annulee");
}

export async function confirmTransportReceipt(id: string) {
  await requireRole(["admin", "medecin", "infirmier", "imagerie", "labo"]);
  const db = await createClient();
  const { error } = await db.rpc("confirm_porter_receipt", { p_request: id });
  revalidatePath("/brancardage");
  redirect(error ? `/brancardage?erreur=${msg(error.message)}` : "/brancardage?ok=reception");
}
