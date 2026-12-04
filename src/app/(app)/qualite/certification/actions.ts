"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { parseCriteria } from "@/lib/certification";

const msg = (s: string) => encodeURIComponent(s);

export async function addFramework(f: FormData) {
  const staff = await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  const name = str(f.get("name"));
  if (!name) redirect(`/qualite/certification?erreur=${msg("Nom du référentiel obligatoire.")}`);
  const rows = parseCriteria(String(f.get("criteria") ?? ""));
  const { data, error } = await supabase.from("cert_frameworks").insert({ clinic_id: staff.clinic_id, name, version: str(f.get("version")), issuer: str(f.get("issuer")) }).select("id").single();
  if (error) redirect(`/qualite/certification?erreur=${msg(error.message)}`);
  if (rows.length) {
    const { error: e2 } = await supabase.from("cert_criteria").insert(rows.map((r) => ({ ...r, clinic_id: staff.clinic_id, framework_id: data!.id })));
    if (e2) redirect(`/qualite/certification?erreur=${msg(e2.code === "23505" ? "Deux critères portent le même code." : e2.message)}`);
  }
  revalidatePath("/qualite/certification"); redirect(`/qualite/certification?ok=${rows.length}`);
}
export async function addCriteria(frameworkId: string, f: FormData) {
  const staff = await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  const rows = parseCriteria(String(f.get("criteria") ?? ""));
  if (!rows.length) redirect(`/qualite/certification?erreur=${msg("Aucune ligne valide : chapitre ; code ; intitulé.")}`);
  const { count } = await supabase.from("cert_criteria").select("id", { count: "exact", head: true }).eq("framework_id", frameworkId);
  const { error } = await supabase.from("cert_criteria").insert(rows.map((r) => ({ ...r, sort: r.sort + (count ?? 0), clinic_id: staff.clinic_id, framework_id: frameworkId })));
  if (error) redirect(`/qualite/certification?erreur=${msg(error.code === "23505" ? "Un code de critère existe déjà dans ce référentiel." : error.message)}`);
  revalidatePath("/qualite/certification"); redirect(`/qualite/certification?ok=${rows.length}`);
}
export async function openCampaign(f: FormData) {
  await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  const visit = String(f.get("visit_date") ?? "");
  const { data, error } = await supabase.rpc("open_cert_campaign", { p_framework: String(f.get("framework_id")), p_name: str(f.get("name")) ?? "", p_kind: String(f.get("kind") ?? "auto_evaluation"), p_visit: /^\d{4}-\d{2}-\d{2}$/.test(visit) ? visit : null });
  if (error) redirect(`/qualite/certification?erreur=${msg(error.message)}`);
  redirect(`/qualite/certification/${data}`);
}
export async function assess(campaignId: string, id: string, f: FormData) {
  const staff = await getStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.from("cert_assessments").update({ level: String(f.get("level")), evidence: str(f.get("evidence")), comment: str(f.get("comment")), ...(f.has("owner_id") ? { owner_id: str(f.get("owner_id")) } : {}), assessed_by: staff.id, assessed_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) redirect(`/qualite/certification/${campaignId}?erreur=${msg(error?.message ?? "Seuls la qualité et le pilote du critère l'évaluent.")}`);
  revalidatePath(`/qualite/certification/${campaignId}`); redirect(`/qualite/certification/${campaignId}?ok=1#c-${id}`);
}
export async function actionFromAssessment(campaignId: string, id: string, title: string) {
  const staff = await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  const { data: a } = await supabase.from("cert_assessments").select("owner_id").eq("id", id).single();
  const { error } = await supabase.from("corrective_actions").insert({ clinic_id: staff.clinic_id, cert_assessment_id: id, title, owner_id: a?.owner_id ?? null, due_date: new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10) });
  if (error) redirect(`/qualite/certification/${campaignId}?erreur=${msg(error.message)}`);
  revalidatePath(`/qualite/certification/${campaignId}`); redirect(`/qualite/certification/${campaignId}?ok=action#c-${id}`);
}
export async function closeCampaign(id: string) {
  await requireRole(["admin", "qualite"]);
  const supabase = await createClient();
  await supabase.from("cert_campaigns").update({ status: "cloturee" }).eq("id", id);
  revalidatePath(`/qualite/certification/${id}`); redirect(`/qualite/certification/${id}?ok=1`);
}
