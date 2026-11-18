import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";
import type { Role, Staff } from "./types";

/** Le membre du personnel connecté, ou redirection. */
export const getStaff = cache(async (): Promise<Staff> => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");
  // second facteur : vérifié s'il existe, obligatoire si l'établissement l'exige
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/connexion/verification");
  const { data: sec } = await supabase.rpc("session_security");
  if (sec?.require_mfa && aal?.currentLevel !== "aal2") redirect("/compte/securite?obligatoire=1");
  const { data } = await supabase
    .from("profiles")
    .select("id, clinic_id, full_name, email, role, active, clinic:clinics(id, name, address, phone, email, logo_url, require_mfa, idle_minutes, is_demo)")
    .eq("id", user.id)
    .maybeSingle();
  if (!data) redirect("/inscription?etape=clinique");
  if (!data.active) redirect("/connexion?erreur=compte-desactive");
  return data as unknown as Staff;
});

/** Bloque la page si le rôle n'est pas autorisé. */
export async function requireRole(roles: Role[]) {
  const staff = await getStaff();
  if (!roles.includes(staff.role)) redirect("/?erreur=acces-refuse");
  return staff;
}

export function can(staff: Staff, roles: Role[]) {
  return roles.includes(staff.role);
}
