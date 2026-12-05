"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { CATARACT_COMPLICATION } from "@/lib/echo-blood-eye";

const dec = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); return s === "" ? null : Number(s); };
/** Acuité saisie en dixièmes (« 5/10 », « 5 ») ou en décimal (« 0,5 ») → décimal. */
const va = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim().replace(",", "."); if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);   // 5/10, 6/18, 1/20
  const n = m ? Number(m[1]) / Number(m[2]) : Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 2 ? Math.round(n * 100) / 100 : NaN;
};
const go = (path: string, error: { message: string } | null, ok: string): never => {
  if (error) redirect(`${path}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(path); redirect(`${path}?ok=${ok}`);
};
async function patientId(f: FormData, path: string) {
  const file = str(f.get("file_number"));
  const { data } = file ? await (await createClient()).from("patients").select("id").eq("file_number", file).maybeSingle() : { data: null };
  if (!data) go(path, { message: "Dossier patient introuvable : vérifiez le numéro." }, "");
  return data!.id as string;
}

export async function addGlaucomaPlan(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const path = "/services-cliniques/OPH/glaucome";
  const pid = await patientId(f, path);
  const { error } = await (await createClient()).from("glaucoma_plans").insert({ patient_id: pid, kind: String(f.get("kind") ?? "angle_ouvert"), target_od: dec(f.get("target_od")), target_og: dec(f.get("target_og")), treatment: str(f.get("treatment")), follow_months: dec(f.get("follow_months")) ?? 6 });
  go(path, error && { message: error.message.includes("glaucoma_plans_active") ? "Ce patient a déjà un plan de suivi actif." : error.message.includes("check") ? "Indiquez une pression cible (entre 5 et 30 mmHg) pour au moins un œil." : error.message }, "plan");
}

export async function closeGlaucomaPlan(id: string) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).from("glaucoma_plans").update({ active: false }).eq("id", id);
  go("/services-cliniques/OPH/glaucome", error, "clos");
}

export async function addCataractCase(f: FormData) {
  await requireRole(["admin", "medecin"]);
  const path = "/services-cliniques/OPH/cataracte";
  const pid = await patientId(f, path);
  const pre = va(f.get("preop_va"));
  if (Number.isNaN(pre)) go(path, { message: "Acuité illisible : écrivez 1/10, 6/18 ou 0,1, ou laissez vide." }, "");
  const { error } = await (await createClient()).from("cataract_cases").insert({ patient_id: pid, eye: String(f.get("eye") ?? "od"), preop_va: pre, iol_power: dec(f.get("iol_power")), technique: str(f.get("technique")) });
  go(path, error, "cas");
}

export async function recordCataract(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const path = "/services-cliniques/OPH/cataracte";
  const step = String(f.get("step") ?? "");
  const supabase = await createClient();
  if (step === "chirurgie") {
    const comps = f.getAll("complications").map(String).filter((c) => c in CATARACT_COMPLICATION);
    const { error } = await supabase.from("cataract_cases").update({ surgery_on: str(f.get("surgery_on")), technique: str(f.get("technique")), iol_power: dec(f.get("iol_power")), complications: comps, surgeon_id: staff.id, status: "opere" }).eq("id", id);
    go(path, error, "opere");
  }
  const p = va(f.get("va_presenting")), b = va(f.get("va_best"));
  if (p == null || Number.isNaN(p) || Number.isNaN(b)) go(path, { message: "Acuité avec la correction habituelle obligatoire (ex. 5/10)." }, "");
  const { error } = await supabase.from("cataract_cases").update({ va_presenting: p, va_best: b, outcome_on: str(f.get("outcome_on")), status: "suivi_fait" }).eq("id", id);
  go(path, error && { message: error.message.includes("check") ? "Date du contrôle : après la chirurgie." : error.message }, "resultat");
}
