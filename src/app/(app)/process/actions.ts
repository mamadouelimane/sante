"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { ALL_ROLES } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const num = (v: FormDataEntryValue | null) => { const t = String(v ?? "").trim().replace(/\s/g, "").replace(",", "."); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
const to = (pid: string, q: string): never => redirect(`/process/${pid}?${q}`);
const res = (pid: string, error: { message: string } | null, ok: string) => to(pid, error ? `erreur=${msg(error.message)}` : `ok=${ok}`);

export async function saveProcess(id: string | null, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const row = { name: str(f.get("name")) ?? "", kind: String(f.get("kind") ?? "support"), pilot_id: str(f.get("pilot_id")), purpose: str(f.get("purpose")), scope: str(f.get("scope")),
    inputs: str(f.get("inputs")), outputs: str(f.get("outputs")), review_months: Math.min(60, Math.max(1, toInt(f.get("review_months"), 12))) };
  if (!row.name) redirect(`/process${id ? `/${id}` : ""}?erreur=${msg("Nommez le processus.")}`);
  if (id) { const { error } = await supabase.from("processes").update(row).eq("id", id); res(id, error, "enregistre"); }
  const { data, error } = await supabase.from("processes").insert({ ...row, code: (str(f.get("code")) ?? "").toUpperCase(), sort: 50 }).select("id").single();
  if (error) redirect(`/process?erreur=${msg(error.code === "23505" ? "Ce code de processus existe déjà." : error.message)}`);
  to(data!.id, "ok=cree");
}

export async function addIndicator(pid: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).from("process_indicators").insert({ process_id: pid, name: str(f.get("name")), unit: str(f.get("unit")) ?? "%", target: num(f.get("target")),
    better: f.get("better") === "bas" ? "bas" : "haut", frequency: String(f.get("frequency") ?? "mensuel") });
  res(pid, error, "indicateur");
}

export async function addMeasure(pid: string, indicator: string, f: FormData) {
  await getStaff();
  const value = num(f.get("value")); const period = String(f.get("period") ?? "");
  if (value === null || !/^\d{4}-\d{2}$/.test(period)) to(pid, `erreur=${msg("Indiquez le mois et la valeur.")}`);
  const { error } = await (await createClient()).from("process_measures").upsert({ indicator_id: indicator, period: `${period}-01`, value, note: str(f.get("note")) }, { onConflict: "indicator_id,period" });
  res(pid, error, "mesure");
}

export async function addRisk(pid: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).from("process_risks").insert({ process_id: pid, description: str(f.get("description")), likelihood: toInt(f.get("likelihood"), 1),
    severity: toInt(f.get("severity"), 1), mitigation: str(f.get("mitigation")) });
  res(pid, error, "risque");
}

export async function setRiskStatus(pid: string, risk: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).from("process_risks").update({ status: String(f.get("status")) }).eq("id", risk);
  res(pid, error, "risque");
}

export async function addReview(pid: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).from("process_reviews").insert({ process_id: pid, held_on: str(f.get("held_on")) ?? undefined, participants: str(f.get("participants")),
    summary: str(f.get("summary")), decisions: str(f.get("decisions")) });
  res(pid, error, "revue");
}

// ---------------------------------------------------------------- documents
const doc = (id: string, q: string): never => redirect(`/process/documents/${id}?${q}`);

export async function createDoc(f: FormData) {
  await getStaff();
  const audience = f.getAll("audience").map(String).filter((r) => (ALL_ROLES as string[]).includes(r));
  const { data, error } = await (await createClient()).rpc("qdoc_create", { p_title: str(f.get("title")) ?? "", p_kind: String(f.get("kind") ?? "procedure"), p_process: str(f.get("process_id")),
    p_department: str(f.get("department_id")), p_audience: audience, p_review: toInt(f.get("review_months"), 24), p_body: String(f.get("body") ?? "") });
  if (error) redirect(`/process/documents/nouveau?erreur=${msg(error.message)}`);
  doc(String(data), "ok=cree");
}

export async function saveDraft(id: string, version: string, f: FormData) {
  await getStaff();
  const { error } = await (await createClient()).rpc("qdoc_save", { p_version: version, p_body: String(f.get("body") ?? ""), p_note: str(f.get("change_note")) ?? "" });
  doc(id, error ? `erreur=${msg(error.message)}` : "ok=enregistre");
}

export async function submitDoc(id: string, version: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const save = await supabase.rpc("qdoc_save", { p_version: version, p_body: String(f.get("body") ?? ""), p_note: str(f.get("change_note")) ?? "" });
  if (save.error) doc(id, `erreur=${msg(save.error.message)}`);
  const { data, error } = await supabase.rpc("qdoc_submit", { p_version: version });
  revalidatePath("/process/documents");
  doc(id, error ? `erreur=${msg(error.message)}` : `ok=${data}`);
}

export async function reviseDoc(id: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("qdoc_revise", { p_doc: id });
  doc(id, error ? `erreur=${msg(error.message)}` : "ok=revision");
}

export async function ackDoc(id: string, version: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("qdoc_ack", { p_version: version });
  revalidatePath("/");
  doc(id, error ? `erreur=${msg(error.message)}` : "ok=lu");
}
