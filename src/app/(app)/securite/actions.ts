"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { toInt } from "@/lib/format";

const back = (vue: string, err?: string | null): never => {
  revalidatePath("/securite");
  redirect(`/securite?vue=${vue}${err ? `&erreur=${encodeURIComponent(err)}` : "&ok=1"}`);
};

export async function savePolicy(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const require_mfa = f.get("require_mfa") === "1";
  if (require_mfa) {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") back("politique", "Activez d'abord la double authentification sur votre propre compte (Mon compte), sinon vous perdriez l'accès.");
  }
  const idle = Math.min(240, Math.max(5, toInt(f.get("idle_minutes"), 15)));
  const { error } = await supabase.from("clinics").update({ require_mfa, idle_minutes: idle }).eq("id", staff.clinic_id);
  back("politique", error?.message);
}

/** Revue guidée d'un accès d'urgence : justifié, ou non justifié avec une explication (signalé à la direction). */
export async function reviewAccess(id: number, outcome: "justifie" | "non_justifie", f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_access_outcome", { p_id: id, p_outcome: outcome, p_note: String(f.get("note") ?? "") });
  back("urgences", error?.message);
}

/** Réponse de la direction à un accès signalé par le patient depuis son portail. */
export async function answerReport(id: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("answer_access_report", { p_report: id, p_status: String(f.get("status") ?? ""), p_response: String(f.get("response") ?? "") });
  back("signalements", error?.message);
}
