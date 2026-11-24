"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { QUALITY } from "@/lib/types";

const enc = encodeURIComponent;
const back = (id: string, q: string): never => redirect(`/qualite/audits/${id}?${q}`);

export async function planAudit(f: FormData) {
  await requireRole(QUALITY);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("plan_audit", { p_template: str(f.get("template")), p_department: str(f.get("department")), p_date: str(f.get("date")), p_samples: Number(f.get("samples")) || 5 });
  if (error) redirect(`/qualite/audits?erreur=${enc(error.message)}`);
  redirect(`/qualite/audits/${data}?ok=planifie`);
}

export async function saveAnswers(id: string, f: FormData) {
  await requireRole(QUALITY);
  const supabase = await createClient();
  const answers: { sample: number; key: string; value: string }[] = [];
  for (const [k, v] of f.entries()) {
    const m = k.match(/^a_(\d+)_(.+)$/);
    if (m) answers.push({ sample: Number(m[1]), key: m[2], value: String(v) });
  }
  const { error } = await supabase.rpc("save_audit_answers", { p_audit: id, p_answers: answers });
  if (error) back(id, `erreur=${enc(error.message)}`);
  revalidatePath(`/qualite/audits/${id}`);
  back(id, "ok=enregistre");
}

export async function addObs(id: string, f: FormData) {
  await requireRole(QUALITY);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_hand_obs", { p_audit: id, p_profession: str(f.get("profession")), p_moment: Number(f.get("moment")), p_action: str(f.get("geste")), p_gloves: f.get("gloves") === "1" });
  if (error) back(id, `erreur=${enc(error.message)}`);
  revalidatePath(`/qualite/audits/${id}`);
  back(id, "ok=observation");
}

export async function closeAudit(id: string, f: FormData) {
  await requireRole(QUALITY);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_audit", { p_audit: id, p_conclusion: str(f.get("conclusion")) });
  if (error) back(id, `erreur=${enc(error.message)}`);
  revalidatePath("/qualite/audits");
  back(id, "ok=clos");
}

export async function addAuditAction(id: string, title: string, f: FormData) {
  await requireRole(QUALITY);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_audit_action", { p_audit: id, p_title: str(f.get("title")) ?? title, p_owner: str(f.get("owner")), p_due: str(f.get("due")) });
  if (error) back(id, `erreur=${enc(error.message)}`);
  back(id, "ok=action");
}
