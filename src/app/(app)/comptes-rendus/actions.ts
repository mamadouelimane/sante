"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient as createPlain } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { str } from "@/lib/format";
import { REPORT_KIND } from "@/lib/clinical-reports";

const AUTHORS = ["admin", "medecin", "imagerie"] as const;
const enc = encodeURIComponent;

export async function createReport(f: FormData) {
  await requireRole([...AUTHORS]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const kind = String(f.get("kind") ?? "autre");
  const back = (m: string): never => redirect(`/comptes-rendus/nouveau?patient=${patient_id}&erreur=${enc(m)}`);
  if (!patient_id) back("Patient manquant.");
  if (!REPORT_KIND[kind]) back("Type de compte rendu inconnu.");
  const { data, error } = await supabase.from("clinical_reports").insert({
    patient_id, kind, specialty: str(f.get("specialty")), template_id: str(f.get("template_id")), title: str(f.get("title")) ?? "", body: String(f.get("body") ?? ""),
    visit_id: str(f.get("visit_id")), admission_id: str(f.get("admission_id")), amends_id: str(f.get("amends_id")),
  }).select("id").single();
  if (error) back(error.message.includes("title") ? "Titre manquant ou trop long." : error.message);
  redirect(`/comptes-rendus/${data!.id}?ok=cree`);
}

export async function saveReport(id: string, f: FormData) {
  await requireRole([...AUTHORS]);
  const supabase = await createClient();
  const { error, count } = await supabase.from("clinical_reports").update({ title: str(f.get("title")) ?? "", body: String(f.get("body") ?? "") }, { count: "exact" }).eq("id", id).eq("status", "brouillon");
  if (error || !count) redirect(`/comptes-rendus/${id}?erreur=${enc(error?.message ?? "Seul l'auteur peut modifier ce brouillon.")}`);
  redirect(`/comptes-rendus/${id}?ok=enregistre`);
}

/** Signature électronique : le mot de passe du signataire est vérifié à nouveau, puis la base fige le compte rendu et calcule son empreinte. */
export async function signReport(id: string, f: FormData) {
  const staff = await requireRole([...AUTHORS]);
  const password = String(f.get("password") ?? "");
  if (!password) redirect(`/comptes-rendus/${id}?erreur=${enc("Saisissez votre mot de passe pour signer.")}`);
  const check = createPlain(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: auth, error: authErr } = await check.auth.signInWithPassword({ email: staff.email ?? "", password });
  if (authErr || auth.user?.id !== staff.id) redirect(`/comptes-rendus/${id}?erreur=${enc("Mot de passe incorrect : le compte rendu n'est pas signé.")}`);
  // surtout pas signOut() global : il fermerait aussi la session du médecin dans son navigateur
  await check.auth.signOut({ scope: "local" }).catch(() => {});
  const supabase = await createClient();
  // le contenu affiché à l'écran est enregistré tel quel avant la signature
  if (f.get("body") !== null) {
    const { error: e1 } = await supabase.from("clinical_reports").update({ title: str(f.get("title")) ?? "", body: String(f.get("body") ?? "") }).eq("id", id).eq("status", "brouillon");
    if (e1) redirect(`/comptes-rendus/${id}?erreur=${enc(e1.message)}`);
  }
  const { error } = await supabase.rpc("sign_report", { p_id: id });
  if (error) redirect(`/comptes-rendus/${id}?erreur=${enc(error.message)}`);
  revalidatePath("/comptes-rendus");
  redirect(`/comptes-rendus/${id}?ok=signe`);
}

export async function deleteDraft(id: string) {
  await requireRole([...AUTHORS]);
  const supabase = await createClient();
  const { data } = await supabase.from("clinical_reports").select("patient_id").eq("id", id).single();
  await supabase.from("clinical_reports").delete().eq("id", id).eq("status", "brouillon");
  redirect(data ? `/patients/${data.patient_id}?ok=modifie` : "/comptes-rendus");
}

export async function saveTemplate(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { name: str(f.get("name")) ?? "", specialty: str(f.get("specialty")) ?? "Autre", kind: String(f.get("kind") ?? "autre"), body: String(f.get("body") ?? ""), active: f.get("active") !== "0", updated_at: new Date().toISOString() };
  const { error } = id ? await supabase.from("report_templates").update(row).eq("id", id) : await supabase.from("report_templates").insert(row);
  redirect(`/parametres/modeles-cr?${error ? `erreur=${enc(error.code === "23505" ? "Un modèle porte déjà ce nom." : error.message)}` : "ok=1"}`);
}
