"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const KINDS = ["patient", "organisme", "etat", "fournisseur", "personnel", "autre"];

/** Crée une fiche tiers (le code et le compte collectif sont attribués selon le type). */
export async function createTiers(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const name = str(f.get("name"));
  const kind = String(f.get("kind") ?? "");
  if (!name || name.length < 2) redirect(`/comptabilite/tiers?erreur=${msg("Indiquez le nom du tiers.")}`);
  if (!KINDS.includes(kind)) redirect(`/comptabilite/tiers?erreur=${msg("Choisissez le type de tiers.")}`);
  const { data, error } = await supabase.from("third_parties").insert({
    clinic_id: staff.clinic_id, name, kind, ninea: str(f.get("ninea")), phone: str(f.get("phone")), email: str(f.get("email")), address: str(f.get("address")),
    payment_terms_days: Math.min(365, Math.max(0, toInt(f.get("payment_terms_days"), 30))),
  }).select("id").single();
  if (error) redirect(`/comptabilite/tiers?erreur=${msg(error.code === "23505" ? "Un tiers de ce type porte déjà ce nom." : error.message)}`);
  revalidatePath("/comptabilite/tiers");
  redirect(`/comptabilite/tiers/${data!.id}?ok=cree`);
}

export async function updateTiers(id: string, f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.from("third_parties").update({
    ninea: str(f.get("ninea")), phone: str(f.get("phone")), email: str(f.get("email")), address: str(f.get("address")),
    payment_terms_days: Math.min(365, Math.max(0, toInt(f.get("payment_terms_days"), 30))), active: f.get("active") === "on",
  }).eq("id", id);
  revalidatePath(`/comptabilite/tiers/${id}`);
  redirect(`/comptabilite/tiers/${id}?${error ? `erreur=${msg(error.message)}` : "ok=modifie"}`);
}
