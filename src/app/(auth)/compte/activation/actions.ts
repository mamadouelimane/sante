"use server";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { findActivation, findAuthUser } from "@/lib/activation";
import { passwordProblem } from "@/lib/password";

export async function activateAccount(f: FormData) {
  const code = String(f.get("code") ?? "");
  const back = (m: string) => redirect(`/compte/activation?code=${encodeURIComponent(code)}&erreur=${encodeURIComponent(m)}`);
  const password = String(f.get("password") ?? "");
  if (password !== String(f.get("confirm") ?? "")) back("Les deux mots de passe ne correspondent pas.");
  const problem = passwordProblem(password);
  if (problem) back(problem);
  const admin = createServiceClient();
  const a = await findActivation(admin, code);
  if (!a) redirect(`/compte/activation?code=${encodeURIComponent(code)}`);
  if (a.kind === "personnel") {
    const { data: profile } = await admin.from("profiles").select("active")
      .eq("id", a.user_id ?? "").eq("clinic_id", a.clinic_id ?? "").maybeSingle();
    if (!profile?.active) back("Le compte est suspendu ou son affectation est indisponible.");
  }
  // le lien est consommé avant toute autre opération : un double envoi du formulaire ne peut pas le réutiliser
  const { data: used } = await admin.from("account_activations").update({ used_at: new Date().toISOString() }).eq("id", a.id).is("used_at", null).select("id");
  if (!used?.length) redirect(`/compte/activation?code=${encodeURIComponent(code)}`);
  let userId = a.user_id ?? (await findAuthUser(admin, a.email));
  if (userId) {
    const { error } = await admin.auth.admin.updateUserById(userId, { password, email_confirm: true, ...(a.kind === "operateur" ? { ban_duration: "none" } : {}) });
    if (error) back(error.message);
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email: a.email, password, email_confirm: true });
    if (error || !data.user) back(error?.message ?? "Création du compte impossible.");
    userId = data.user!.id;
  }
  if (a.kind === "operateur") {
    await admin.from("platform_operators").upsert({ user_id: userId }, { onConflict: "user_id" });
    await admin.from("platform_operator_invites").update({ accepted_at: new Date().toISOString() }).eq("email", a.email);
  }
  await admin.from("admin_actions").insert({
    actor_id: userId, actor_email: a.email, scope: a.kind === "operateur" ? "plateforme" : "etablissement", clinic_id: a.clinic_id,
    action: "compte_active", target_type: a.kind === "operateur" ? "operateur" : "compte", target_id: userId, target_label: a.email,
  });
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: a.email, password });
  if (error) redirect("/connexion");
  if (a.kind === "operateur") {
    const { data: required } = await supabase.rpc("platform_mfa_required");
    redirect(required ? "/compte/securite?obligatoire=1&suite=/plateforme" : "/plateforme");
  }
  redirect("/");
}
