import { createClient } from "./supabase/server";

export type Specialty = "pediatrie" | "gyneco" | null;
/** Spécialité d'un service, d'après son nom : elle ajoute au secrétariat une liste de travail propre. */
export function specialtyOf(name: string): Specialty {
  if (/p[ée]dia|n[ée]onat/i.test(name)) return "pediatrie";
  if (/gyn|obst|matern/i.test(name)) return "gyneco";
  return null;
}
export const WORKFLOW: Record<string, { label: string; tone: "warn" | "info" | "primary" | "ok" }> = {
  a_mettre_en_forme: { label: "À mettre en forme", tone: "warn" },
  a_signer: { label: "À signer par le médecin", tone: "info" },
  a_envoyer: { label: "À envoyer", tone: "primary" },
  envoye: { label: "Envoyé", tone: "ok" },
};
export const CHANNEL: Record<string, string> = {
  portail: "Portail patient", main_propre: "Remis en main propre", courrier: "Courrier postal", email: "Courriel", medecin_traitant: "Au médecin traitant / adresseur", dossier: "Classé au dossier",
};

/** Services dont l'utilisateur peut ouvrir le secrétariat, dans l'ordre d'affichage. */
export async function mySecretariatDepartments() {
  const supabase = await createClient();
  const { data: ids } = await supabase.rpc("my_secretariat_departments");
  const list = ((ids ?? []) as unknown as string[]).map((x) => (typeof x === "string" ? x : (x as { my_secretariat_departments: string }).my_secretariat_departments));
  if (!list.length) return [];
  const { data } = await supabase.from("departments").select("id, name, kind, sort").in("id", list).eq("active", true).order("sort").order("name");
  return (data ?? []) as { id: string; name: string; kind: string }[];
}
