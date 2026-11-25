"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const go = (back: string, q: string): never => redirect(`${back}${back.includes("?") ? "&" : "?"}${q}`);
const err = (back: string, m: string) => go(back, `erreur=${encodeURIComponent(m)}`);
const num = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? "").replace(",", ".")); return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null; };

export async function addCase(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", (str(f.get("file")) ?? "").toUpperCase()).maybeSingle();
  if (!p) err("/oncologie", "Numéro de dossier introuvable.");
  const { data, error } = await supabase.rpc("add_cancer_case", { p_patient: p!.id, p_icd: str(f.get("icd")) ?? "", p_site: str(f.get("site")) ?? "", p_histology: str(f.get("histology")),
    p_basis: String(f.get("basis") ?? "clinique"), p_date: str(f.get("date")), p_tnm: str(f.get("tnm")), p_stage: str(f.get("stage")) });
  if (error) err("/oncologie", error.message);
  redirect(`/oncologie/${data}?ok=cree`);
}

export async function addBoard(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_tumor_board", { p_case: id, p_date: str(f.get("date")), p_participants: str(f.get("participants")) ?? "", p_decision: str(f.get("decision")) ?? "", p_modalities: f.getAll("modality").map(String) });
  revalidatePath(`/oncologie/${id}`);
  if (error) err(`/oncologie/${id}`, error.message);
  go(`/oncologie/${id}`, "ok=rcp");
}

export async function prescribeCycle(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prescribe_cycle", { p_case: id, p_protocol: str(f.get("protocol_id")), p_cycle: toInt(f.get("cycle"), 1), p_date: str(f.get("date")),
    p_weight: num(f.get("weight")), p_height: num(f.get("height")), p_reduction: toInt(f.get("reduction"), 0), p_neutro: num(f.get("neutro")), p_platelets: toInt(f.get("platelets"), -1) < 0 ? null : toInt(f.get("platelets"), 0), p_note: str(f.get("note")), p_override: str(f.get("override")) ?? "" });
  revalidatePath(`/oncologie/${id}`);
  if (error) err(`/oncologie/${id}`, error.message);
  go(`/oncologie/${id}`, `ok=${(data as { status: string }).status}`);
}

export async function cycleStep(id: string, cycle: string, step: "valider" | "administrer") {
  await requireRole(["admin", "medecin", "infirmier", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cycle_step", { p_cycle: cycle, p_step: step });
  revalidatePath(`/oncologie/${id}`);
  if (error) err(`/oncologie/${id}`, error.message);
  go(`/oncologie/${id}`, `ok=${step}`);
}

export async function setCaseStatus(id: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_cancer_status", { p_case: id, p_status: String(f.get("status")) });
  if (error) err(`/oncologie/${id}`, error.message);
  go(`/oncologie/${id}`, "ok=statut");
}

export async function seedProtocols() {
  const staff = await requireRole(["admin", "medecin", "pharmacie"]);
  const supabase = await createClient();
  await supabase.rpc("seed_chemo_protocols", { p_clinic: staff.clinic_id });
  go("/oncologie", "ok=protocoles");
}

export async function addToxicity(id: string, cycle: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("chemo_toxicity", { p_cycle: cycle, p_term: str(f.get("term")) ?? "", p_grade: toInt(f.get("grade"), 1), p_action: str(f.get("action")), p_fn: f.get("fn") === "on" });
  revalidatePath(`/oncologie/${id}`);
  if (error) err(`/oncologie/${id}`, error.message);
  go(`/oncologie/${id}`, "ok=toxicite");
}
