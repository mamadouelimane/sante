import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** Opérateur de la plateforme connecté, avec double authentification vérifiée ; sinon redirection. */
export const requireOperator = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  const { data: op } = await supabase.rpc("is_platform_operator");
  if (!op) redirect("/?erreur=acces-refuse");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/connexion/verification");
  if (aal?.currentLevel !== "aal2") {
    const { data: required } = await supabase.rpc("platform_mfa_required");
    if (required) redirect("/compte/securite?obligatoire=1&suite=/plateforme");
  }
  return { id: user.id, email: user.email ?? "" };
});

export const ACTION_LABEL: Record<string, string> = {
  compte_suspendu: "Compte suspendu", compte_reactive: "Compte réactivé", droits_modifies: "Droits modifiés", profil_type_applique: "Profil type appliqué",
  acces_revus: "Accès revus", politique_securite: "Politique de sécurité modifiée", operateur_invite: "Opérateur invité", operateur_active: "Opérateur activé",
  operateur_retire: "Opérateur retiré", etablissement_suspendu: "Établissement suspendu", etablissement_reactive: "Établissement réactivé",
  inscriptions_ouvertes: "Inscriptions ouvertes", inscriptions_fermees: "Inscriptions fermées", compte_cree: "Compte créé", compte_invite: "Compte invité",
  acces_reinitialise: "Lien d'accès réémis", mfa_retiree: "Double authentification retirée", compte_active: "Compte activé",
};

export function since(d: string | null | undefined) {
  if (!d) return "jamais";
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days <= 0 ? "aujourd'hui" : days === 1 ? "hier" : days < 60 ? `il y a ${days} j` : `il y a ${Math.round(days / 30)} mois`;
}
