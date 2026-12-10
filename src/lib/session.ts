import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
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
  // compte ou établissement suspendus : message explicite (le profil n'est alors plus lisible)
  if (sec?.has_profile && !sec.active) redirect("/connexion?erreur=compte-desactive");
  if (sec?.clinic_suspended) redirect("/connexion?erreur=etablissement-suspendu");
  if (sec?.require_mfa && aal?.currentLevel !== "aal2") redirect("/compte/securite?obligatoire=1");
  const { data } = await supabase
    .from("profiles")
    .select("id, clinic_id, full_name, email, role, extra_roles, active, workspaces, ui_style, department_id, clinic:clinics(id, name, address, phone, email, logo_url, require_mfa, idle_minutes, is_demo, suspended_at, ui_style, scope_mode, scope_since, ux_measure)")
    .eq("id", user.id)
    .maybeSingle();
  if (!data) {
    const { data: op } = await supabase.rpc("is_platform_operator");
    redirect(op ? "/plateforme" : "/inscription?etape=clinique");
  }
  if (!data.active) redirect("/connexion?erreur=compte-desactive");
  if ((data.clinic as unknown as { suspended_at: string | null } | null)?.suspended_at) redirect("/connexion?erreur=etablissement-suspendu");
  // appareil autorisé ? (politique de l'établissement ; les administrateurs ne sont jamais bloqués)
  const dev = (await cookies()).get("gs_device")?.value;
  if (dev) {
    const { data: st } = await supabase.rpc("device_check", { p_hash: createHash("sha256").update(dev).digest("hex"), p_label: deviceLabel((await headers()).get("user-agent") ?? "") });
    if (st && st !== "autorise") redirect(`/appareil?statut=${st}`);
  }
  return data as unknown as Staff;
});

/** Bloque la page si le rôle n'est pas autorisé. */
export async function requireRole(roles: Role[]) {
  const staff = await getStaff();
  if (!can(staff, roles)) redirect("/?erreur=acces-refuse");
  return staff;
}

/** Rôle principal ou rôle complémentaire accordé par l'administrateur. */
export function can(staff: Staff, roles: Role[]) {
  return roles.includes(staff.role) || (staff.extra_roles ?? []).some((r) => roles.includes(r));
}

/** Libellé lisible d'un appareil à partir de l'agent utilisateur (navigateur et système). */
export function deviceLabel(ua: string) {
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iPhone/iPad" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Système inconnu";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navigateur";
  return `${br} sur ${os}`;
}

/** Espace de travail actif (cookie du poste) parmi ceux de l'agent, et style d'interface retenu. */
export async function getWorkspaceContext(staff: Staff) {
  const { workspacesFor } = await import("./workspaces");
  const list = workspacesFor(staff.role, staff.workspaces, staff.extra_roles ?? []);
  const jar = await cookies();
  const fromPath = /^\/espace\/([a-z]+)/.exec((await headers()).get("x-gs-path") ?? "")?.[1];
  const wanted = fromPath ?? jar.get("gs-ws")?.value;
  const active = list.find((w) => w.key === wanted) ?? list[0] ?? null;
  const preview = jar.get("gs-ui")?.value;
  const style = (["gravity", "expanse", "epic"].includes(preview ?? "") ? preview : staff.ui_style ?? staff.clinic.ui_style ?? "gravity") as "gravity" | "expanse" | "epic";
  // affichage choisi sur ce poste : densité (auto = selon le service) et thème (clair, nuit)
  const d = jar.get("gs-density")?.value;
  const densityPref = (["confort", "standard", "compact"].includes(d ?? "") ? d : "auto") as "auto" | "confort" | "standard" | "compact";
  const density = densityPref !== "auto" ? densityPref : (AUTO_DENSITY[active?.key ?? ""] ?? "standard");
  const theme = (jar.get("gs-theme")?.value === "nuit" ? "nuit" : "clair") as "clair" | "nuit";
  return { list, active, style, density, densityPref, theme };
}

/** Densité par défaut d'un espace : confortable à l'accueil (public, tablette), compacte au laboratoire et en comptabilité. */
const AUTO_DENSITY: Record<string, "confort" | "compact"> = { accueil: "confort", urgences: "confort", hospitalisation: "confort", laboratoire: "compact", finances: "compact", imagerie: "compact" };
