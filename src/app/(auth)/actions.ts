"use server";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { str } from "@/lib/format";
import { passwordProblem } from "@/lib/password";

export async function signIn(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (error) redirect("/connexion?erreur=identifiants");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/connexion/verification");
  redirect("/");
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
