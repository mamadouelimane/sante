"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { parseGs1 } from "@/lib/gs1";
import { COUNT_ITEMS } from "@/lib/theatre";

const CARE = ["admin", "medecin", "infirmier"] as const;
import { STEPS, stepIndex, type StepKey, type Timed } from "@/lib/theatre-steps";
const enc = encodeURIComponent;
const int = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? Math.round(Number(s)) : null; };
function back(path: string, error: { message: string } | null, ok: string): never {
  revalidatePath(path.split("?")[0].split("#")[0]);
  const [base, hash] = path.split("#");
  redirect(`${base}${base.includes("?") ? "&" : "?"}${error ? `erreur=${enc(error.message.includes("violates check") ? "Saisie incomplète ou hors limites." : error.message.includes("duplicate key") ? "Déjà enregistré." : error.message)}` : `ok=${ok}`}${hash ? `#${hash}` : ""}`);
}

export async function signConsent(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const side = str(f.get("side"));
  if (!side) redirect(`/bloc/${id}?erreur=${enc("Précisez le côté opéré (ou « sans objet »).")}`);
  if (f.get("site_marked") !== "1" && side !== "sans_objet") redirect(`/bloc/${id}?erreur=${enc("Le site opératoire doit être marqué sur le patient.")}`);
  const { error } = await supabase.from("surgical_consents").insert({ clinic_id: staff.clinic_id, surgery_id: id, signer_name: str(f.get("signer_name")) ?? "", relationship: str(f.get("relationship")) ?? "patient",
    risks_explained: str(f.get("risks")) ?? "", alternatives: str(f.get("alternatives")), interpreter: str(f.get("interpreter")), signature: str(f.get("signature")), witness: str(f.get("witness")), explained_by: staff.id });
  if (!error) await supabase.from("surgeries").update({ side, site_marked: f.get("site_marked") === "1" || side === "sans_objet" }).eq("id", id);
  back(`/bloc/${id}`, error, "consentement");
}
export async function saveCounts(id: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const supabase = await createClient();
  const rows = COUNT_ITEMS.map(([k]) => ({ item: k, initial: int(f.get(`${k}_initial`)), added: int(f.get(`${k}_added`)) ?? 0, final: int(f.get(`${k}_final`)), resolution: str(f.get(`${k}_resolution`)) }))
    .filter((r) => r.initial !== null);
  if (!rows.length) redirect(`/bloc/${id}?erreur=${enc("Saisissez au moins un comptage initial.")}#comptage`);
  const { error } = await supabase.from("surgical_counts").upsert(rows.map((r) => ({ ...r, clinic_id: staff.clinic_id, surgery_id: id, counted_by: staff.id, updated_at: new Date().toISOString() })), { onConflict: "surgery_id,item" });
  const gap = rows.find((r) => r.final !== null && r.final !== (r.initial ?? 0) + r.added && !r.resolution);
  back(`/bloc/${id}#comptage`, error, gap ? "ecart" : "comptage");
}
export async function addImplant(id: string, patient: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const code = String(f.get("gs1") ?? "").trim();
  let g: { gtin: string | null; lot: string | null; serial: string | null; expiry: string | null } = { gtin: null, lot: str(f.get("lot")), serial: str(f.get("serial")), expiry: str(f.get("expiry")) };
  if (code) {
    const p = parseGs1(code);
    if (p.errors.length) redirect(`/bloc/${id}?erreur=${enc(`Code GS1 illisible : ${p.errors.join(", ")}.`)}`);
    g = { gtin: p.gtin, lot: p.lot ?? g.lot, serial: p.serial ?? g.serial, expiry: p.expiry ?? g.expiry };
  }
  if (g.expiry && g.expiry < new Date().toISOString().slice(0, 10)) redirect(`/bloc/${id}?erreur=${enc("Implant périmé : ne pas poser.")}`);
  if (!g.lot && !g.serial) redirect(`/bloc/${id}?erreur=${enc("Le numéro de lot ou de série est obligatoire pour un implant.")}`);
  const { error } = await (await createClient()).from("surgery_implants").insert({ clinic_id: staff.clinic_id, surgery_id: id, patient_id: patient, description: str(f.get("description")) ?? "",
    manufacturer: str(f.get("manufacturer")), gtin: g.gtin, lot: g.lot, serial: g.serial, expiry: g.expiry, site: str(f.get("site")), implanted_by: staff.id });
  back(`/bloc/${id}`, error, "implant");
}
export async function stamp(id: string, field: StepKey, backTo?: string) {
  await requireRole([...CARE]);
  const supabase = await createClient();
  const { data: cur } = await supabase.from("surgeries").select(`status, scheduled_at, duration_min, ${STEPS.map(([k]) => k).join(", ")}`).eq("id", id).maybeSingle();
  const c = cur as unknown as Timed | null;
  const target = backTo ?? `/bloc/${id}`;
  // la sortie de salle de réveil passe par la SSPI (critères de sortie vérifiés)
  if (field === "pacu_out_at") redirect(`/bloc/sspi?erreur=${enc("La sortie de salle de réveil se fait depuis la SSPI, après vérification des critères de sortie.")}`);
  // étapes en avant seulement : on peut en sauter une (induction sous anesthésie locale…), jamais revenir en arrière
  if (!c || c.status === "annulee" || STEPS.findIndex(([k]) => k === field) <= stepIndex(c)) redirect(`${target}${target.includes("?") ? "&" : "?"}erreur=${enc("Étape déjà enregistrée ou hors de l'ordre : rechargez la page.")}`);
  const now = new Date().toISOString();
  const patch: Record<string, string> = { [field]: now };
  // passage « en cours » à l'incision : la check-list OMS (avant l'anesthésie, avant l'incision) et le consentement sont alors exigés en base
  if (field === "incision_at" && c!.status === "programmee") { patch.status = "en_cours"; patch.started_at = now; }
  if (field === "out_room_at") patch.ended_at = now;
  const { error } = await supabase.from("surgeries").update(patch).eq("id", id);
  if (backTo) { revalidatePath("/bloc/temps-reel"); redirect(error ? `${backTo}${backTo.includes("?") ? "&" : "?"}erreur=${enc(error.message)}` : backTo); }
  back(`/bloc/${id}`, error, "heure");
}
export async function startEras(id: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const { error } = await (await createClient()).from("surgery_eras").insert({ clinic_id: staff.clinic_id, surgery_id: id, pathway_id: str(f.get("pathway_id")), items: {}, updated_by: staff.id });
  back(`/bloc/${id}#eras`, error, "eras");
}
export async function saveEras(id: string, items: string[], f: FormData) {
  const staff = await requireRole([...CARE]);
  const val = Object.fromEntries(items.map((it, i) => [it, f.get(`e_${i}`) === "1"]));
  const { error } = await (await createClient()).from("surgery_eras").update({ items: val, updated_by: staff.id, updated_at: new Date().toISOString() }).eq("surgery_id", id);
  back(`/bloc/${id}#eras`, error, "eras");
}
export async function cancelSurgery(id: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).from("surgeries").update({ status: "annulee", cancel_reason: str(f.get("reason")), cancel_category: str(f.get("category")) ?? "autre" }).eq("id", id);
  back(`/bloc/${id}`, error, "annulee");
}
export async function saveBlock(f: FormData) {
  const staff = await requireRole(["admin", "direction", "medecin"]);
  const { error } = await (await createClient()).from("theatre_blocks").insert({ clinic_id: staff.clinic_id, theatre_id: str(f.get("theatre_id")), weekday: int(f.get("weekday")),
    start_time: str(f.get("start_time")), end_time: str(f.get("end_time")), specialty: str(f.get("specialty")) ?? "", surgeon_id: str(f.get("surgeon_id")), release_hours: int(f.get("release_hours")) ?? 48 });
  back("/bloc/vacations", error, "vacation");
}
export async function removeBlock(block: string) {
  await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).from("theatre_blocks").update({ active: false }).eq("id", block);
  back("/bloc/vacations", error, "retiree");
}
export async function savePreference(f: FormData) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  const surgeon = staff.role === "medecin" ? staff.id : str(f.get("surgeon_id"));
  const { error } = await (await createClient()).from("preference_cards").upsert({ clinic_id: staff.clinic_id, surgeon_id: surgeon, procedure: str(f.get("procedure")) ?? "",
    positioning: str(f.get("positioning")), sets: f.getAll("sets").map(String), instruments: str(f.get("instruments")), consumables: str(f.get("consumables")),
    implants: str(f.get("implants")), notes: str(f.get("notes")), updated_at: new Date().toISOString() }, { onConflict: "clinic_id,surgeon_id,procedure" });
  back("/bloc/preferences", error, "fiche");
}
export async function recordSsi(surgery: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("ssi_record", { p_surgery: surgery, p_method: str(f.get("method")) ?? "telephone", p_infection: f.get("infection") === "1",
    p_depth: str(f.get("depth")), p_criteria: str(f.get("criteria")) ?? "" });
  back("/bloc/infections", error, "suivi");
}
export async function addMm(f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).from("mm_cases").insert({ clinic_id: staff.clinic_id, surgery_id: str(f.get("surgery_id")), kind: str(f.get("kind")) ?? "complication",
    clavien: int(f.get("clavien")), description: str(f.get("description")) ?? "" });
  back("/bloc/rmm", error, "ajout");
}
export async function reviewMm(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "direction", "qualite"]);
  const { error } = await (await createClient()).rpc("mm_review", { p_case: id, p: { reviewed_on: str(f.get("reviewed_on")), analysis: str(f.get("analysis")), avoidable: str(f.get("avoidable")),
    actions: str(f.get("actions")), clavien: str(f.get("clavien")) } });
  back("/bloc/rmm", error, "revu");
}
