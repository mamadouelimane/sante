"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { createActivation, findAuthUser, unusablePassword } from "@/lib/activation";
import { ALL_ROLES, type Role } from "@/lib/types";

const person = (id: string, q: Record<string, string>) => redirect(`/parametres/utilisateurs/${id}?${new URLSearchParams(q).toString()}`);
const go = (vue: string, q: Record<string, string>) => redirect(`/parametres/utilisateurs?${new URLSearchParams({ vue, ...q }).toString()}`);
const roles = (v: FormDataEntryValue[]) => v.map(String).filter((r): r is Role => (ALL_ROLES as string[]).includes(r));

/** Le compte visé appartient-il à l'établissement de l'administrateur ? (indispensable avant toute action avec la clé de service) */
async function ownUser(id: string, clinicId: string) {
  const admin = createServiceClient();
  const { data } = await admin.from("profiles").select("id, email, full_name, clinic_id").eq("id", id).maybeSingle();
  if (!data || data.clinic_id !== clinicId) go("comptes", { erreur: "Compte introuvable dans votre établissement." });
  return { admin, p: data! };
}

export async function inviteUser(f: FormData) {
  const me = await requireRole(["admin"]);
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const name = String(f.get("full_name") ?? "").trim();
  const code = String(f.get("template") ?? "");
  const dept = String(f.get("department_id") ?? "") || null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name || !code) go("inviter", { erreur: "Nom, adresse e-mail et profil type sont obligatoires." });
  const supabase = await createClient();
  const { data: t } = await supabase.from("staff_templates").select("code, label, role, head_of_department, nurse_manager").eq("code", code).maybeSingle();
  if (!t) go("inviter", { erreur: "Profil type inconnu." });
  if ((t!.head_of_department || t!.nurse_manager) && !dept) go("inviter", { erreur: "Ce profil encadre un service : choisissez le service." });
  const admin = createServiceClient();
  if (await findAuthUser(admin, email)) go("inviter", { erreur: "Un compte existe déjà avec cette adresse." });
  const { data: u, error } = await admin.auth.admin.createUser({ email, password: unusablePassword(), email_confirm: true });
  if (error || !u.user) go("inviter", { erreur: error?.message ?? "Création impossible." });
  const { error: e2 } = await admin.from("profiles").insert({
    id: u.user!.id, clinic_id: me.clinic_id, email, full_name: name, role: t!.role, phone: String(f.get("phone") ?? "") || null,
    department_id: dept, specialty: String(f.get("specialty") ?? "") || null,
  });
  if (e2) { await admin.auth.admin.deleteUser(u.user!.id); go("inviter", { erreur: e2.message }); }
  const { error: e3 } = await supabase.rpc("apply_staff_template", { p_user: u.user!.id, p_code: code, p_department: dept });
  if (e3) { await admin.from("profiles").delete().eq("id", u.user!.id); await admin.auth.admin.deleteUser(u.user!.id); go("inviter", { erreur: e3.message }); }
  await admin.from("admin_actions").insert({ actor_id: me.id, actor_email: me.email, clinic_id: me.clinic_id, action: "compte_invite", target_type: "compte", target_id: u.user!.id, target_label: name, details: { profil: t!.label } });
  const link = await createActivation(admin, { email, userId: u.user!.id, kind: "personnel", clinicId: me.clinic_id, createdBy: me.id });
  person(u.user!.id, { lien: link, pour: name });
}

export async function saveAccess(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const id = String(f.get("id"));
  const active = f.get("active") !== "0";
  const { error } = await supabase.rpc("set_user_access", { p_user: id, p_role: String(f.get("role")), p_extra: roles(f.getAll("extra_roles")), p_active: active, p_reason: String(f.get("reason") ?? "") || null });
  if (error) person(id, { erreur: error.message });
  // suspension : la session en cours ne peut plus être renouvelée
  const { error: authError } = await createServiceClient().auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  if (authError) person(id, { erreur: "Droits enregistrés dans Gravity Santé. La synchronisation avec le service de connexion a échoué." });
  person(id, { ok: active ? "droits" : "suspendu" });
}

export async function applyTemplate(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const id = String(f.get("id"));
  const { error } = await supabase.rpc("apply_staff_template", { p_user: id, p_code: String(f.get("template")), p_department: String(f.get("department_id") ?? "") || null });
  person(id, error ? { erreur: error.message } : { ok: "profil" });
}

export async function reissueAccess(f: FormData) {
  const me = await requireRole(["admin"]);
  const { admin, p } = await ownUser(String(f.get("id")), me.clinic_id);
  if (!p.email) go("comptes", { erreur: "Compte sans adresse e-mail." });
  if (p.id === me.id) person(p.id, { erreur: "Pour votre propre compte, changez votre mot de passe depuis « Sécurité du compte »." });
  const { error } = await admin.auth.admin.updateUserById(p.id, { password: unusablePassword() });
  if (error) person(p.id, { erreur: "Impossible de réinitialiser cet accès." });
  const link = await createActivation(admin, { email: p.email!, userId: p.id, kind: "personnel", clinicId: me.clinic_id, createdBy: me.id });
  await admin.from("admin_actions").insert({ actor_id: me.id, actor_email: me.email, clinic_id: me.clinic_id, action: "acces_reinitialise", target_type: "compte", target_id: p.id, target_label: p.full_name });
  person(p.id, { lien: link, pour: p.full_name });
}

export async function removeMfa(f: FormData) {
  const me = await requireRole(["admin"]);
  const { admin, p } = await ownUser(String(f.get("id")), me.clinic_id);
  const reason = String(f.get("reason") ?? "").trim();
  if (!reason) person(p.id, { erreur: "Indiquez le motif (ex. téléphone perdu)." });
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: p.id });
  if (error) person(p.id, { erreur: "Impossible de vérifier les facteurs de sécurité." });
  const results = await Promise.all((data?.factors ?? []).map((factor) =>
    admin.auth.admin.mfa.deleteFactor({ userId: p.id, id: factor.id }),
  ));
  if (results.some((result) => result.error)) person(p.id, { erreur: "Certains facteurs n’ont pas pu être retirés. Vérifiez l’état du compte." });
  await admin.from("admin_actions").insert({ actor_id: me.id, actor_email: me.email, clinic_id: me.clinic_id, action: "mfa_retiree", target_type: "compte", target_id: p.id, target_label: p.full_name, details: { motif: reason } });
  person(p.id, { ok: "mfa" });
}

export async function markReviewed(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_access_reviewed", { p_user: String(f.get("id")) });
  go("revue", error ? { erreur: error.message } : { ok: "revu" });
}

export async function savePolicy(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_security_policy", { p_mfa_roles: roles(f.getAll("mfa_roles")), p_require_all: f.get("require_all") === "1", p_idle: Number(f.get("idle")) || 15 });
  go("securite", error ? { erreur: error.message } : { ok: "politique" });
}

/** Services dont un(e) secrétaire médical(e) tient le secrétariat (en plus de son service de rattachement). */
export async function saveSecretariatScopes(f: FormData) {
  await requireRole(["admin"]);
  const id = String(f.get("id"));
  const supabase = await createClient();
  const scopes = [...new Set(f.getAll("dept").map(String))].map((department_id) => ({
    department_id, valid_until: String(f.get(`until_${department_id}`) ?? "") || null,
  }));
  const { error } = await supabase.rpc("replace_secretariat_scopes", { p_user: id, p_scopes: scopes });
  person(id, error ? { erreur: error.message } : { ok: "secretariat" });
}
