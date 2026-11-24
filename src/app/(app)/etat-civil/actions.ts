"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getConnector, sendCivilDeclaration } from "@/lib/national";

const R = ["admin", "medecin", "infirmier", "accueil"] as const;
const back = (q: string): never => redirect(`/etat-civil?${q}`);

export async function prepareBirth(f: FormData) {
  await requireRole([...R]);
  const { data, error } = await (await createClient()).rpc("prepare_birth_declaration", { p_newborn: String(f.get("newborn")), p_extra: {
    enfant_prenom: String(f.get("enfant_prenom") ?? ""), enfant_nom: String(f.get("enfant_nom") ?? ""), pere_prenom: String(f.get("pere_prenom") ?? ""), pere_nom: String(f.get("pere_nom") ?? ""), pere_nin: String(f.get("pere_nin") ?? ""),
  } });
  if (error) back(`erreur=${encodeURIComponent(error.message)}`);
  redirect(`/etat-civil/${data}?ok=prepare`);
}
export async function prepareDeath(f: FormData) {
  await requireRole(["admin", "medecin", "accueil"]);
  const { data, error } = await (await createClient()).rpc("prepare_death_declaration", { p_death: String(f.get("death")) });
  if (error) back(`erreur=${encodeURIComponent(error.message)}`);
  redirect(`/etat-civil/${data}?ok=prepare`);
}
export async function transmit(id: string) {
  await requireRole([...R]);
  const supabase = await createClient();
  const { data: d } = await supabase.from("civil_declarations").select("kind, number, verification_code, data, status").eq("id", id).maybeSingle();
  if (!d) back("erreur=introuvable");
  const c = await getConnector(supabase, "etat_civil");
  if (c.mode === "desactive") redirect(`/etat-civil/${id}?erreur=${encodeURIComponent("Connecteur d'état civil désactivé : imprimez la déclaration et remettez-la au centre d'état civil.")}`);
  const a = await sendCivilDeclaration(c, d!);
  const { error } = await supabase.rpc("mark_civil_declaration", { p_id: id, p_status: a.status === "erreur" ? d!.status : a.status, p_reference: a.reference, p_error: a.error });
  redirect(`/etat-civil/${id}?${error ? `erreur=${encodeURIComponent(error.message)}` : a.status === "erreur" || a.status === "rejetee" ? `erreur=${encodeURIComponent(a.error ?? "Échec")}` : `ok=${a.status}`}`);
}
