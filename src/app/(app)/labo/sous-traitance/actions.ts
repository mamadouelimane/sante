"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const enc = encodeURIComponent;

export async function savePartner(f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const name = str(f.get("name"));
  if (!name) redirect(`/labo/sous-traitance?erreur=${enc("Nom du laboratoire obligatoire.")}`);
  const { error } = await supabase.from("lab_partners").insert({ name, city: str(f.get("city")), contact: str(f.get("contact")), tat_days: toInt(f.get("tat_days")) ?? 7 });
  if (error) redirect(`/labo/sous-traitance?erreur=${enc(error.code === "23505" ? "Ce laboratoire existe déjà." : error.message)}`);
  revalidatePath("/labo/sous-traitance");
  redirect("/labo/sous-traitance?ok=partenaire");
}

/** Envoi d'analyses d'une demande à un laboratoire de référence : bordereau numéroté, date de retour attendue. */
export async function sendReferral(order: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const items = f.getAll("item").map(String).filter(Boolean);
  const partner = str(f.get("partner_id"));
  if (!partner || !items.length) redirect(`/labo/${order}?erreur=${enc("Choisissez le laboratoire de référence et au moins une analyse.")}#sous-traitance`);
  const { data: p } = await supabase.from("lab_partners").select("tat_days").eq("id", partner!).maybeSingle();
  const expected = new Date(Date.now() + (p?.tat_days ?? 7) * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supabase.from("lab_referrals").insert({ order_id: order, partner_id: partner, item_ids: items, note: str(f.get("note")), expected_at: expected }).select("id").single();
  if (error) redirect(`/labo/${order}?erreur=${enc(error.message)}#sous-traitance`);
  revalidatePath(`/labo/${order}`);
  redirect(`/labo/sous-traitance/${data!.id}?ok=envoye`);
}

export async function referralStep(id: string, step: "resultat_recu" | "annule") {
  const staff = await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const { data: r } = await supabase.from("lab_referrals").update(step === "resultat_recu" ? { status: step, received_at: new Date().toISOString(), received_by: staff.id } : { status: step })
    .eq("id", id).eq("status", "envoye").select("order_id").maybeSingle();
  revalidatePath("/labo/sous-traitance");
  // résultat reçu : on va le saisir dans la demande
  redirect(step === "resultat_recu" && r ? `/labo/${r.order_id}?ok=retour_sous_traitance` : "/labo/sous-traitance?ok=annule");
}
