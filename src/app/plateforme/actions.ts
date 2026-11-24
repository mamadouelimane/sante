"use server";
import { redirect } from "next/navigation";
import { requireOperator } from "@/lib/platform";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { createActivation, findAuthUser, unusablePassword } from "@/lib/activation";

const back = (path: string, q: Record<string, string>) => redirect(`${path}?${new URLSearchParams(q).toString()}`);

export async function setClinicSuspension(f: FormData) {
  await requireOperator();
  const supabase = await createClient();
  const suspend = f.get("suspend") === "1";
  const { error } = await supabase.rpc("platform_set_clinic_suspension", { p_clinic: String(f.get("id")), p_suspend: suspend, p_reason: String(f.get("reason") ?? "") || null });
  back("/plateforme/etablissements", error ? { erreur: error.message } : { ok: suspend ? "suspendu" : "reactive" });
}

export async function setRegistration(f: FormData) {
  await requireOperator();
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_set_registration", { p_open: f.get("open") === "1" });
  back("/plateforme", error ? { erreur: error.message } : { ok: "inscriptions" });
}

export async function setUserActive(f: FormData) {
  await requireOperator();
  const supabase = await createClient();
  const id = String(f.get("id")), active = f.get("active") === "1";
  const { error } = await supabase.rpc("platform_set_user_active", { p_user: id, p_active: active, p_reason: String(f.get("reason") ?? "") || null });
  if (!error) await createServiceClient().auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  back("/plateforme/utilisateurs", error ? { erreur: error.message, q: String(f.get("q") ?? "") } : { ok: active ? "reactive" : "suspendu", q: String(f.get("q") ?? "") });
}

export async function resetUserMfa(f: FormData) {
  const op = await requireOperator();
  const id = String(f.get("id"));
  const admin = createServiceClient();
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: id });
  for (const fa of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: id, id: fa.id });
  const { data: p } = await admin.from("profiles").select("full_name, clinic_id").eq("id", id).maybeSingle();
  await admin.from("admin_actions").insert({ actor_id: op.id, actor_email: op.email, scope: "plateforme", clinic_id: p?.clinic_id ?? null, action: "mfa_retiree", target_type: "compte", target_id: id, target_label: p?.full_name ?? id,
    details: { motif: String(f.get("reason") ?? "") } });
  back("/plateforme/utilisateurs", { ok: "mfa", q: String(f.get("q") ?? "") });
}

export async function reissueUserAccess(f: FormData) {
  const op = await requireOperator();
  const id = String(f.get("id"));
  const admin = createServiceClient();
  const { data: p } = await admin.from("profiles").select("email, full_name, clinic_id").eq("id", id).maybeSingle();
  if (!p?.email) back("/plateforme/utilisateurs", { erreur: "Compte sans adresse e-mail." });
  await admin.auth.admin.updateUserById(id, { password: unusablePassword() });
  const link = await createActivation(admin, { email: p!.email, userId: id, kind: "personnel", clinicId: p!.clinic_id, createdBy: op.id });
  await admin.from("admin_actions").insert({ actor_id: op.id, actor_email: op.email, scope: "plateforme", clinic_id: p!.clinic_id, action: "acces_reinitialise", target_type: "compte", target_id: id, target_label: p!.full_name });
  back("/plateforme/utilisateurs", { lien: link, pour: p!.full_name, q: String(f.get("q") ?? "") });
}

export async function inviteOperator(f: FormData) {
  const op = await requireOperator();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_invite_operator", { p_email: email });
  if (error) back("/plateforme/operateurs", { erreur: error.message });
  const admin = createServiceClient();
  const link = await createActivation(admin, { email, userId: await findAuthUser(admin, email), kind: "operateur", createdBy: op.id });
  back("/plateforme/operateurs", { lien: link, pour: email });
}

export async function removeOperator(f: FormData) {
  await requireOperator();
  const supabase = await createClient();
  const id = String(f.get("id") ?? "");
  const { error } = await supabase.rpc("platform_remove_operator", { p_user: id || null, p_email: String(f.get("email") ?? "") || null });
  back("/plateforme/operateurs", error ? { erreur: error.message } : { ok: "retire" });
}

export async function setOperatorMfa(f: FormData) {
  await requireOperator();
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_set_operator_mfa", { p_required: f.get("required") === "1" });
  back("/plateforme", error ? { erreur: error.message } : { ok: "mfa" });
}

export async function createClinic(f: FormData) {
  const op = await requireOperator();
  const name = String(f.get("name") ?? "").trim(), full = String(f.get("full_name") ?? "").trim();
  const email = String(f.get("email") ?? "").trim().toLowerCase(), phone = String(f.get("phone") ?? "").trim() || null;
  if (!name || !full || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) back("/plateforme/etablissements", { erreur: "Nom de l'établissement, nom et adresse e-mail de l'administrateur obligatoires." });
  const admin = createServiceClient();
  if (await findAuthUser(admin, email)) back("/plateforme/etablissements", { erreur: "Un compte existe déjà avec cette adresse." });
  const { data: u, error } = await admin.auth.admin.createUser({ email, password: unusablePassword(), email_confirm: true });
  if (error || !u.user) back("/plateforme/etablissements", { erreur: error?.message ?? "Création du compte impossible." });
  const supabase = await createClient();
  const { data: clinic, error: e2 } = await supabase.rpc("platform_create_clinic", { p_admin: u.user!.id, p_name: name, p_full_name: full, p_phone: phone });
  if (e2) { await admin.auth.admin.deleteUser(u.user!.id); back("/plateforme/etablissements", { erreur: e2.message }); }
  const link = await createActivation(admin, { email, userId: u.user!.id, kind: "personnel", clinicId: clinic as string, createdBy: op.id });
  back("/plateforme/etablissements", { lien: link, pour: `${full} (administrateur de ${name})` });
}
