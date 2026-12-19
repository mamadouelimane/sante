"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { CHECK_PAUSES } from "@/lib/maternity-safety";

const CARE = ["admin", "medecin", "infirmier"] as const;
const enc = encodeURIComponent;
const int = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? Math.round(Number(s.replace(",", "."))) : null; };
const dec = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? Number(s.replace(",", ".")) : null; };
const when = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim(); return s ? new Date(`${s}:00Z`).toISOString() : null; };
const yn = (v: FormDataEntryValue | null) => (v === "1" ? true : v === "0" ? false : null);
const clean = (m: string) => (m.includes("violates check") ? "Valeur hors limites : vérifiez la saisie." : m.includes("duplicate key") ? "Déjà enregistré." : m);
function back(path: string, error: { message: string } | null, ok: string): never {
  revalidatePath(path.split("?")[0]);
  redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `erreur=${enc(clean(error.message))}` : `ok=${ok}`}`);
}

// ---------------------------------------------------------------- guide de soins du travail
export async function addLcgObs(id: string, record: string, f: FormData) {
  await requireRole([...CARE]);
  const p: Record<string, unknown> = {
    observed_at: when(f.get("observed_at")), fhr: int(f.get("fhr")), fhr_decel: str(f.get("fhr_decel")), liquor: str(f.get("liquor")), meconium: int(f.get("meconium")),
    fetal_position: str(f.get("fetal_position")), caput: int(f.get("caput")), moulding: int(f.get("moulding")), cervix_cm: dec(f.get("cervix")), descent_fifths: int(f.get("descent")),
    contractions_10min: int(f.get("contr")), contraction_secs: int(f.get("contr_secs")), oxytocin_drops: int(f.get("oxy")), maternal_pulse: int(f.get("pulse")),
    bp_sys: int(f.get("sys")), bp_dia: int(f.get("dia")), temp: dec(f.get("temp")), urine_protein: str(f.get("prot")), urine_acetone: str(f.get("acet")),
    companion: yn(f.get("companion")), pain_relief: yn(f.get("pain_relief")), oral_fluid: yn(f.get("oral_fluid")), posture: str(f.get("posture")),
    drugs: str(f.get("drugs")), assessment: str(f.get("assessment")), plan: str(f.get("plan")), note: str(f.get("note")),
  };
  const { error } = await (await createClient()).rpc("add_lcg_obs", { p_record: record, p: Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null)) });
  back(`/maternite/${id}/partogramme`, error && error.message.includes("labour_obs_check") ? { message: "Saisissez au moins une mesure." } : error, "mesure");
}

// ---------------------------------------------------------------- liste de contrôle
export async function saveChecklist(id: string, pause: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const def = CHECK_PAUSES.find((c) => c.key === pause);
  if (!def) redirect(`/maternite/${id}/accouchement`);
  const items = Object.fromEntries(def!.items.map(([k]) => [k, f.get(`i_${k}`) === "1"]));
  const missing = Object.values(items).filter((v) => !v).length;
  const note = str(f.get("note"));
  if (missing > 0 && !note) redirect(`/maternite/${id}/accouchement?erreur=${enc("Expliquez pourquoi certains points ne sont pas faits (ou « non indiqué »).")}#${pause}`);
  const { error } = await (await createClient()).from("birth_checklists").upsert({ clinic_id: staff.clinic_id, pregnancy_id: id, pause, items, missing, note, done_by: staff.id, done_at: new Date().toISOString() }, { onConflict: "pregnancy_id,pause" });
  back(`/maternite/${id}/accouchement`, error, "checklist");
}

// ---------------------------------------------------------------- hémorragie du post-partum
export async function pphMeasure(id: string, delivery: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("pph_measure", { p_delivery: delivery, p_minutes: int(f.get("minutes")) ?? 0, p_volume: int(f.get("volume")), p_signs: f.getAll("signs").map(String) });
  back(`/maternite/${id}/accouchement`, error, "mesure_sang");
}
export async function pphStep(id: string, bundle: string, step: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("pph_step", { p_bundle: bundle, p_step: step, p_detail: str(f.get("detail")) ?? "" });
  back(`/maternite/${id}/accouchement`, error, "geste");
}
export async function pphClose(id: string, bundle: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).rpc("pph_close", { p_bundle: bundle, p_status: str(f.get("status")) ?? "", p_note: str(f.get("note")) ?? "" });
  back(`/maternite/${id}/accouchement`, error, "hpp_close");
}

// ---------------------------------------------------------------- césarienne, déclenchement, antécédents
export async function csDecision(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).from("cs_decisions").insert({ clinic_id: staff.clinic_id, pregnancy_id: id, category: str(f.get("category")) ?? "programmee", indication: str(f.get("indication")) ?? "", decided_by: staff.id });
  back(`/maternite/${id}/accouchement`, error, "cesarienne");
}
export async function csSecond(id: string, decision: string, agree: boolean, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("cs_second_opinion", { p_decision: decision, p_agree: agree, p_note: str(f.get("note")) ?? "" });
  back(`/maternite/${id}/accouchement`, error, "second_avis");
}
export async function saveInduction(id: string, f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).from("inductions").insert({
    clinic_id: staff.clinic_id, pregnancy_id: id, indication: str(f.get("indication")) ?? "", method: str(f.get("method")) ?? "",
    dilation: int(f.get("dilation")) ?? 0, effacement: int(f.get("effacement")) ?? 0, station: int(f.get("station")) ?? 0, consistency: int(f.get("consistency")) ?? 0, position: int(f.get("position")) ?? 0,
    decided_by: staff.id,
  });
  back(`/maternite/${id}/accouchement`, error, "declenchement");
}
export async function setPreviousCs(id: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).from("pregnancies").update({ previous_cs: int(f.get("previous_cs")) ?? 0 }).eq("id", id);
  back(`/maternite/${id}/accouchement`, error, "antecedents");
}

// ---------------------------------------------------------------- suites de couches
export async function addMaternalObs(id: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const row = { clinic_id: staff.clinic_id, pregnancy_id: id, observed_at: when(f.get("observed_at")) ?? new Date().toISOString(), rr: int(f.get("rr")), spo2: int(f.get("spo2")), temp: dec(f.get("temp")),
    sys: int(f.get("sys")), dia: int(f.get("dia")), hr: int(f.get("hr")), consciousness: str(f.get("consciousness")), pain: int(f.get("pain")), lochia: str(f.get("lochia")),
    proteinuria: str(f.get("proteinuria")), note: str(f.get("note")), observed_by: staff.id };
  if ([row.rr, row.spo2, row.temp, row.sys, row.hr].every((v) => v === null)) redirect(`/maternite/${id}/suites?erreur=${enc("Saisissez au moins une constante.")}`);
  const { error } = await (await createClient()).from("maternal_obs").insert(row);
  back(`/maternite/${id}/suites`, error, "meows");
}
export async function savePostnatal(id: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const { error } = await (await createClient()).from("postnatal_visits").upsert({
    clinic_id: staff.clinic_id, pregnancy_id: id, contact: str(f.get("contact")) ?? "h24", visit_date: str(f.get("visit_date")) ?? new Date().toISOString().slice(0, 10),
    bleeding: str(f.get("bleeding")), sys: int(f.get("sys")), dia: int(f.get("dia")), temp: dec(f.get("temp")), uterus: str(f.get("uterus")), perineum: str(f.get("perineum")),
    breasts: str(f.get("breasts")), epds: int(f.get("epds")), breastfeeding: str(f.get("breastfeeding")), contraception: str(f.get("contraception")),
    danger_signs: f.getAll("danger").map(String), notes: str(f.get("notes")), seen_by: staff.id,
  }, { onConflict: "pregnancy_id,contact" });
  back(`/maternite/${id}/suites`, error, "contact");
}

// ---------------------------------------------------------------- nouveau-né
export async function addNewbornCheck(nb: string, f: FormData) {
  const staff = await requireRole([...CARE]);
  const row = { clinic_id: staff.clinic_id, newborn_id: nb, checked_at: when(f.get("checked_at")) ?? new Date().toISOString(), contact: str(f.get("contact")),
    weight_g: int(f.get("weight_g")), length_cm: dec(f.get("length_cm")), head_cm: dec(f.get("head_cm")), temp: dec(f.get("temp")), bilirubin: int(f.get("bilirubin")),
    feeding: str(f.get("feeding")), kangaroo_hours: dec(f.get("kangaroo_hours")), cord: str(f.get("cord")), danger_signs: f.getAll("danger").map(String), note: str(f.get("note")), checked_by: staff.id };
  const { error } = await (await createClient()).from("newborn_checks").insert(row);
  back(`/maternite/nouveau-ne/${nb}`, error, "examen");
}
export async function neonatalUnit(nb: string, admit: boolean, f: FormData) {
  await requireRole([...CARE]);
  const reason = str(f.get("reason"));
  if (admit && !reason) redirect(`/maternite/nouveau-ne/${nb}?erreur=${enc("Indiquez le motif d'admission en néonatologie.")}`);
  const { data, error } = await (await createClient()).from("newborns").update(admit
    ? { neonatal_unit: true, unit_admitted_at: new Date().toISOString(), unit_discharged_at: null, unit_reason: reason }
    : { neonatal_unit: false, unit_discharged_at: new Date().toISOString() })
    .eq("id", nb).eq("alive", true).eq("neonatal_unit", !admit).select("id").maybeSingle();
  back(`/maternite/nouveau-ne/${nb}`, error ?? (data ? null : { message: "Ce dossier n’est plus dans l’état attendu. Rechargez la page." }), admit ? "admis" : "sorti");
}

// ---------------------------------------------------------------- revue des décès
export async function saveReview(review: string, f: FormData) {
  await requireRole(["admin", "medecin", "direction", "qualite"]);
  const { error } = await (await createClient()).rpc("mortality_review_save", { p_review: review, p: {
    reviewed_on: str(f.get("reviewed_on")), participants: str(f.get("participants")), cause: str(f.get("cause")), avoidable: str(f.get("avoidable")),
    delay1: f.get("delay1") === "1", delay2: f.get("delay2") === "1", delay3: f.get("delay3") === "1", delays_note: str(f.get("delays_note")), actions: str(f.get("actions")) } });
  back(`/maternite/revues/${review}`, error, "revue");
}
