"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getConnector, sendCivilDeclaration } from "@/lib/national";

const R = ["admin", "medecin", "infirmier", "accueil"] as const;
const back = (q: string): never => redirect(`/etat-civil?${q}`);

export async function prepareBirth(f: FormData) {
  await requireRole([...R]);
  const newborn = String(f.get("newborn") ?? "");
  const db = await createClient();
  const existing = () => db.from("civil_declarations").select("id").eq("newborn_id", newborn).maybeSingle();
  const { data: prepared } = await existing();
  if (prepared) redirect(`/etat-civil/${prepared.id}`);
  const value = (key: string) => String(f.get(key) ?? "").trim();
  const first = value("enfant_prenom");
  const last = value("enfant_nom");
  if (!first || !last) back(new URLSearchParams({ naissance: newborn, erreur: "Renseignez le prénom et le nom confirmés de l’enfant." }).toString());
  const { data, error } = await db.rpc("prepare_birth_declaration", { p_newborn: newborn, p_extra: {
    enfant_prenom: first, enfant_nom: last, pere_prenom: value("pere_prenom"), pere_nom: value("pere_nom"), pere_nin: value("pere_nin"),
  } });
  if (error?.code === "23505") {
    const { data: concurrent } = await existing();
    if (concurrent) redirect(`/etat-civil/${concurrent.id}`);
  }
  if (error) back(new URLSearchParams({ naissance: newborn, erreur: error.message }).toString());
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
