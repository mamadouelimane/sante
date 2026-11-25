"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { eddFrom, gaWeeks } from "@/lib/maternity";

const ROLES = ["admin", "medecin", "infirmier"] as const;
const enc = encodeURIComponent;
const num = (v: FormDataEntryValue | null) => { const x = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : null; };
const list = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export async function declarePregnancy(f: FormData) {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const patient_id = str(f.get("patient_id"));
  const lmp = str(f.get("lmp"));
  if (!patient_id || !lmp) redirect(`/maternite?erreur=${enc("Patiente et date des dernières règles obligatoires.")}`);
  const ga = gaWeeks(lmp!).weeks;
  if (ga < 2 || ga > 44) redirect(`/maternite?patient=${patient_id}&erreur=${enc("Date des dernières règles incohérente (âge gestationnel entre 2 et 44 semaines attendu).")}`);
  const { data: p } = await supabase.from("patients").select("sex").eq("id", patient_id!).single();
  if (p?.sex === "M") redirect(`/maternite?erreur=${enc("Ce dossier est enregistré au sexe masculin.")}`);
  const { data, error } = await supabase.from("pregnancies").insert({
    clinic_id: staff.clinic_id, patient_id, lmp, edd: eddFrom(lmp!), gravida: toInt(f.get("gravida"), 1), para: toInt(f.get("para"), 0), previous_cs: toInt(f.get("previous_cs"), 0),
    risk_factors: f.getAll("risk").map(String), created_by: staff.id,
  }).select("id").single();
  if (error) redirect(`/maternite?patient=${patient_id}&erreur=${enc(error.code === "23505" ? "Cette patiente a déjà une grossesse en cours." : error.message)}`);
  redirect(`/maternite/${data!.id}?ok=declaree`);
}

export async function addAncVisit(id: string, lmp: string, f: FormData) {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const date = str(f.get("visit_date")) ?? new Date().toISOString().slice(0, 10);
  const { error } = await supabase.from("anc_visits").insert({
    clinic_id: staff.clinic_id, pregnancy_id: id, visit_date: date, ga_weeks: gaWeeks(lmp, date).weeks,
    weight: num(f.get("weight")), sys: num(f.get("sys")), dia: num(f.get("dia")), fundal_height: num(f.get("fundal_height")),
    fetal_hr: num(f.get("fetal_hr")), presentation: str(f.get("presentation")), edema: f.get("edema") === "1",
    proteinuria: str(f.get("proteinuria")), hb: num(f.get("hb")), td_dose: num(f.get("td_dose")), ipt_dose: num(f.get("ipt_dose")),
    iron_folate: f.get("iron_folate") === "1", llin: f.get("llin") === "1", hiv_test: str(f.get("hiv_test")), syphilis_test: str(f.get("syphilis_test")),
    danger_signs: f.getAll("danger").map(String), notes: str(f.get("notes")), next_visit: str(f.get("next_visit")), seen_by: staff.id,
  });
  revalidatePath(`/maternite/${id}`);
  redirect(`/maternite/${id}${error ? `?erreur=${enc(error.message)}` : "?ok=cpn"}`);
}

export async function recordDelivery(id: string, f: FormData) {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const { data: preg } = await supabase.from("pregnancies").select("patient_id, lmp, status, patient:patients(first_name, last_name, address, phone, payer_id, coverage_rate, rights_until)").eq("id", id).single();
  if (!preg || preg.status !== "en_cours") redirect(`/maternite/${id}?erreur=${enc("Grossesse déjà clôturée.")}`);
  const at = str(f.get("delivered_at")) ? new Date(String(f.get("delivered_at"))).toISOString() : new Date().toISOString();
  const { data: adm } = await supabase.from("admissions").select("id").eq("patient_id", preg!.patient_id).eq("status", "en_cours").maybeSingle();
  const { data: d, error } = await supabase.from("deliveries").insert({
    clinic_id: staff.clinic_id, pregnancy_id: id, admission_id: adm?.id ?? null, delivered_at: at, ga_weeks: gaWeeks(preg!.lmp, at).weeks,
    mode: str(f.get("mode")) ?? "voie_basse", labour_onset: str(f.get("labour_onset")) ?? "spontane", presentation: str(f.get("presentation")) ?? "cephalique", amtsl: f.get("amtsl") === "1", blood_loss_ml: num(f.get("blood_loss_ml")),
    perineum: str(f.get("perineum")), complications: list(f.get("complications")), attendant_id: staff.id, notes: str(f.get("notes")),
  }).select("id").single();
  if (error) redirect(`/maternite/${id}?erreur=${enc(error.message)}`);
  const mother = preg!.patient as unknown as { first_name: string; last_name: string; address: string | null; phone: string | null };
  const n = Math.min(4, Math.max(1, toInt(f.get("count"), 1)));
  for (let i = 1; i <= n; i++) {
    const alive = f.get(`alive_${i}`) !== "0";
    const sex = str(f.get(`sex_${i}`));
    let pid: string | null = null;
    if (alive) {
      // dossier de l'enfant, rattaché à sa mère
      const { data: child } = await supabase.from("patients").insert({
        clinic_id: staff.clinic_id, created_by: staff.id, file_number: "", first_name: `Bébé ${n > 1 ? i + " " : ""}de ${mother.first_name}`,
        last_name: mother.last_name, sex: sex === "F" || sex === "M" ? sex : null, birth_date: at.slice(0, 10),
        address: mother.address, phone: mother.phone, mother_id: preg!.patient_id,
      }).select("id").single();
      pid = child?.id ?? null;
    }
    await supabase.from("newborns").insert({
      clinic_id: staff.clinic_id, delivery_id: d!.id, patient_id: pid, rank: i, sex: sex === "F" || sex === "M" ? sex : null, alive,
      weight_g: num(f.get(`weight_${i}`)), apgar1: num(f.get(`apgar1_${i}`)), apgar5: num(f.get(`apgar5_${i}`)),
      resuscitated: f.get(`resus_${i}`) === "1", breastfed_1h: f.get(`breast_${i}`) === "1", vitamin_k: f.get(`vitk_${i}`) === "1",
      bcg: f.get(`bcg_${i}`) === "1", polio0: f.get(`polio_${i}`) === "1", hepb0: f.get(`hepb_${i}`) === "1",
    });
  }
  revalidatePath("/maternite");
  redirect(`/maternite/${id}?ok=accouchement`);
}

export async function closePregnancy(id: string, f: FormData) {
  await requireRole([...ROLES]);
  const supabase = await createClient();
  if (!str(f.get("reason"))) redirect(`/maternite/${id}?erreur=${enc("Indiquez le motif.")}`);
  const { data } = await supabase.from("pregnancies").select("risk_factors").eq("id", id).single();
  await supabase.from("pregnancies").update({ status: "interrompue", closed_at: new Date().toISOString(), risk_factors: [...(data?.risk_factors ?? []), `Interruption : ${str(f.get("reason"))}`] }).eq("id", id).eq("status", "en_cours");
  redirect(`/maternite/${id}?ok=close`);
}
