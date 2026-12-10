"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { passwordProblem } from "@/lib/password";
import { staffDestination, verificationUrl } from "@/lib/staff-login-path";

export type EnrollState = { factorId?: string; qr?: string; secret?: string; error?: string; done?: boolean };

export async function enrollTotp(): Promise<EnrollState> {
  const supabase = await createClient();
  const { data: list } = await supabase.auth.mfa.listFactors();
  // on retire les tentatives non terminées
  for (const f of list?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Gravity Santé ${new Date().toISOString().slice(0, 16)}` });
  if (error) return { error: error.message };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function confirmTotp(prev: EnrollState, f: FormData): Promise<EnrollState> {
  const supabase = await createClient();
  const code = String(f.get("code") ?? "").replace(/\s/g, "");
  const factorId = String(f.get("factorId") ?? prev.factorId ?? "");
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { ...prev, error: "Code incorrect ou expiré : réessayez avec le code affiché maintenant." };
  return { done: true };
}

export async function verifyMfa(f: FormData) {
  const supabase = await createClient();
  const code = String(f.get("code") ?? "").replace(/\s/g, "");
  const { data } = await supabase.auth.mfa.listFactors();
  const factor = data?.totp?.[0];
  if (!factor) redirect("/compte/securite");
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) redirect(verificationUrl(f.get("service"), f.get("espace"), true));
  redirect(staffDestination(f.get("service"), f.get("espace")));
}

export async function removeTotp(factorId: string) {
  const supabase = await createClient();
  const { data: sec } = await supabase.rpc("session_security");
  if (sec?.require_mfa) redirect("/compte/securite?erreur=" + encodeURIComponent("Votre établissement exige la double authentification : elle ne peut pas être retirée."));
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  redirect(`/compte/securite?${error ? "erreur=" + encodeURIComponent(error.message) : "ok=retire"}`);
}

export async function changePassword(f: FormData) {
  const supabase = await createClient();
  const pw = String(f.get("password") ?? "");
  const problem = passwordProblem(pw);
  if (problem) redirect(`/compte/securite?erreur=${encodeURIComponent(problem)}`);
  if (pw !== String(f.get("confirm") ?? "")) redirect(`/compte/securite?erreur=${encodeURIComponent("Les deux mots de passe ne correspondent pas.")}`);
  const { error } = await supabase.auth.updateUser({ password: pw });
  redirect(`/compte/securite?${error ? "erreur=" + encodeURIComponent(error.message) : "ok=motdepasse"}`);
}
