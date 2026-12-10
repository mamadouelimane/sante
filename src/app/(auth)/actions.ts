"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { str } from "@/lib/format";
import { passwordProblem } from "@/lib/password";
import { WS, type WorkspaceKey } from "@/lib/workspaces";
import { serviceSlug, staffDestination, verificationUrl } from "@/lib/staff-login-path";

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  // connexion depuis la page d'un service (/acces/<espace>) : on y revient en cas d'erreur, on y entre en cas de succès
  const espace = String(formData.get("espace") ?? "");
  const space = WS.has(espace as WorkspaceKey) ? espace : null;
  const service = serviceSlug(formData.get("service"));
  const professionalEntry = formData.get("entree") === "professionnel";
  const back = service ? `/espace-professionnel/services/${service}`
    : space ? (professionalEntry ? `/espace-professionnel/metiers/${space}` : `/acces/${space}`) : "/connexion";
  // blocage temporaire après 5 échecs en 15 minutes pour cette adresse
  const admin = createServiceClient();
  const { data: lock } = await admin.rpc("login_lock_seconds", { p_email: email });
  if (Number(lock) > 0) redirect(`${back}?erreur=bloque&min=${Math.ceil(Number(lock) / 60)}#connexion`);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password: String(formData.get("password") ?? "") });
  if (error) {
    await admin.rpc("login_failed", { p_email: email });
    redirect(`${back}?erreur=identifiants#connexion`);
  }
  await admin.rpc("login_succeeded", { p_email: email });
  // identifiant d'appareil posé dès la connexion (contrôle des appareils autorisés)
  const jar = await cookies();
  if (!jar.get("gs_device")) jar.set("gs_device", crypto.randomUUID() + crypto.randomUUID().replace(/-/g, ""), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 730 });
  // l'espace choisi devient l'espace actif (la page de l'espace vérifie ensuite que le compte y a droit)
  if (space) jar.set("gs-ws", space, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect(verificationUrl(service, space));
  redirect(staffDestination(service, space));
}

export async function signUp(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!(await registrationOpen())) redirect("/inscription");
  const problem = passwordProblem(password);
  if (problem) redirect(`/inscription?erreur=${encodeURIComponent(problem)}`);
  // Compte activé directement (pas d'email de confirmation à cliquer)
  const admin = createServiceClient();
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    const msg = /already|registered|exists/i.test(error.message) ? "Un compte existe déjà avec cet email. Connectez-vous." : error.message;
    redirect(`/inscription?erreur=${encodeURIComponent(msg)}`);
  }
  const supabase = await createClient();
  const { error: e2 } = await supabase.auth.signInWithPassword({ email, password });
  if (e2) redirect("/connexion?erreur=identifiants");
  await createClinicFor(formData);
}

/** Inscriptions publiques ouvertes ? (fermées pendant la phase de tests) */
export async function registrationOpen() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("registration_open");
  return data === true;
}

export async function createClinic(formData: FormData) {
  await createClinicFor(formData);
}

async function createClinicFor(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_clinic", {
    p_name: str(formData.get("clinic")) ?? "Ma clinique",
    p_full_name: str(formData.get("full_name")) ?? "Administrateur",
    p_phone: str(formData.get("phone")),
  });
  if (error) redirect(`/inscription?etape=clinique&erreur=${encodeURIComponent(error.message)}`);
  redirect("/parametres?bienvenue=1");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/connexion");
}
