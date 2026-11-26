import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./supabase/server";

// Indicateurs mensuels transmis à l'entrepôt national (DHIS2, EDS-SN).
export const INDICATOR_GROUPS = ["Activité hospitalière", "Santé de la mère et du nouveau-né", "Nutrition (PCIMA)", "Vaccination (PEV)", "Maladies sous programme"] as const;
export const INDICATORS: { key: string; label: string; group: (typeof INDICATOR_GROUPS)[number] }[] = [
  { key: "consultations", label: "Consultations externes réalisées", group: "Activité hospitalière" },
  { key: "nouveaux_patients", label: "Nouveaux dossiers patients", group: "Activité hospitalière" },
  { key: "urgences", label: "Passages aux urgences", group: "Activité hospitalière" },
  { key: "urgences_graves", label: "Passages aux urgences triés N1 ou N2", group: "Activité hospitalière" },
  { key: "admissions", label: "Admissions en hospitalisation", group: "Activité hospitalière" },
  { key: "sorties", label: "Sorties d'hospitalisation (vivants)", group: "Activité hospitalière" },
  { key: "deces", label: "Décès en hospitalisation", group: "Activité hospitalière" },
  { key: "transferts", label: "Transferts vers une autre structure", group: "Activité hospitalière" },
  { key: "journees", label: "Journées d'hospitalisation", group: "Activité hospitalière" },
  { key: "ordonnances", label: "Ordonnances délivrées", group: "Activité hospitalière" },
  { key: "examens", label: "Demandes d'examens validées", group: "Activité hospitalière" },
  { key: "cpn1", label: "Premières consultations prénatales (CPN1)", group: "Santé de la mère et du nouveau-né" },
  { key: "cpn4", label: "Quatrièmes consultations prénatales (CPN4)", group: "Santé de la mère et du nouveau-né" },
  { key: "accouchements", label: "Accouchements dans l'établissement", group: "Santé de la mère et du nouveau-né" },
  { key: "cesariennes", label: "Césariennes", group: "Santé de la mère et du nouveau-né" },
  { key: "hpp", label: "Hémorragies du post-partum (≥ 500 ml)", group: "Santé de la mère et du nouveau-né" },
  { key: "naissances_vivantes", label: "Naissances vivantes", group: "Santé de la mère et du nouveau-né" },
  { key: "mort_nes", label: "Mort-nés", group: "Santé de la mère et du nouveau-né" },
  { key: "faible_poids", label: "Naissances vivantes de moins de 2 500 g", group: "Santé de la mère et du nouveau-né" },
  { key: "allaitement_1h", label: "Nouveau-nés allaités dans l'heure", group: "Santé de la mère et du nouveau-né" },
  { key: "deces_maternels", label: "Décès maternels", group: "Santé de la mère et du nouveau-né" },
  { key: "mas_admissions", label: "Admissions pour malnutrition aiguë sévère", group: "Nutrition (PCIMA)" },
  { key: "mam_admissions", label: "Admissions pour malnutrition aiguë modérée", group: "Nutrition (PCIMA)" },
  { key: "pcima_gueris", label: "Sorties guéries", group: "Nutrition (PCIMA)" },
  { key: "pcima_deces", label: "Décès en cours de traitement", group: "Nutrition (PCIMA)" },
  { key: "pcima_abandons", label: "Abandons", group: "Nutrition (PCIMA)" },
  { key: "vacc_bcg", label: "Doses de BCG administrées", group: "Vaccination (PEV)" },
  { key: "vacc_penta3", label: "Doses de Penta 3 administrées", group: "Vaccination (PEV)" },
  { key: "vacc_rr1", label: "Doses de RR 1 administrées", group: "Vaccination (PEV)" },
  { key: "vacc_vaa", label: "Doses de vaccin antiamaril administrées", group: "Vaccination (PEV)" },
  { key: "vacc_doses", label: "Total des doses de vaccin administrées", group: "Vaccination (PEV)" },
  { key: "palu_confirmes", label: "Cas de paludisme confirmés", group: "Maladies sous programme" },
  { key: "tb_cas", label: "Cas de tuberculose notifiés", group: "Maladies sous programme" },
];

/** Clés des indicateurs hebdomadaires SIMR : cas et décès par maladie à déclaration obligatoire. */
export const simrKey = (code: string, what: "cas" | "deces") => `simr_${code}_${what}`;
/** Période DHIS2 hebdomadaire (« 2026W48 ») ou mensuelle (« 202611 »). */
export const isWeekPeriod = (p: string) => /^\d{4}W\d{1,2}$/.test(p);

/** Valeurs du mois. Sans client : session de l'utilisateur (RLS) ; avec un client de service, préciser l'établissement. */
export async function monthlyValues(month: string, db?: SupabaseClient, clinicId?: string) {
  const supabase = db ?? await createClient();
  const own = (q: any) => (clinicId ? q.eq("clinic_id", clinicId) : q); // eslint-disable-line @typescript-eslint/no-explicit-any
  const start = `${month}-01`;
  const d = new Date(`${start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1);
  const end = d.toISOString().slice(0, 10);
  const c = async (t: string, f: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const { count } = await f(own(supabase.from(t).select("id", { count: "exact", head: true })));
    return count ?? 0;
  };
  const [consultations, nouveaux, urgences, graves, admissions, sorties, deces, transferts, ordonnances, examens, stays] = await Promise.all([
    c("opd_visits", (q) => q.eq("status", "terminee").gte("visit_date", start).lt("visit_date", end)),
    c("patients", (q) => q.gte("created_at", start).lt("created_at", end)),
    c("er_visits", (q) => q.gte("arrived_at", start).lt("arrived_at", end)),
    c("er_visits", (q) => q.lte("triage", 2).gte("arrived_at", start).lt("arrived_at", end)),
    c("admissions", (q) => q.gte("admitted_at", start).lt("admitted_at", end)),
    c("admissions", (q) => q.eq("status", "sortie").gte("discharged_at", start).lt("discharged_at", end)),
    c("admissions", (q) => q.eq("status", "decede").gte("discharged_at", start).lt("discharged_at", end)),
    c("admissions", (q) => q.eq("status", "transfere").gte("discharged_at", start).lt("discharged_at", end)),
    c("prescriptions", (q) => q.in("status", ["dispensee", "partielle"]).gte("created_at", start).lt("created_at", end)),
    c("lab_orders", (q) => q.eq("status", "validee").gte("created_at", start).lt("created_at", end)),
    own(supabase.from("admissions").select("admitted_at, discharged_at")).lt("admitted_at", end).or(`discharged_at.is.null,discharged_at.gte.${start}`),
  ]);
  // journées : part de chaque séjour comprise dans le mois (toute journée entamée compte)
  const s0 = Date.parse(start), s1 = Math.min(Date.parse(end), Date.now());
  const journees = ((stays.data ?? []) as { admitted_at: string; discharged_at: string | null }[]).reduce((sum: number, a) => {
    const from = Math.max(s0, Date.parse(a.admitted_at)), to = Math.min(s1, a.discharged_at ? Date.parse(a.discharged_at) : s1);
    return sum + (to > from ? Math.max(1, Math.ceil((to - from) / 86_400_000)) : 0);
  }, 0);
  const cid = clinicId ?? ((await supabase.rpc("current_clinic_id")).data as string | null);
  const { data: extra, error } = cid ? await supabase.rpc("dhis2_extra_values", { p_clinic: cid, p_month: month }) : { data: null, error: null };
  if (error) throw new Error(`Indicateurs DHIS2 : ${error.message}`);
  return { consultations, nouveaux_patients: nouveaux, urgences, urgences_graves: graves, admissions, sorties, deces, transferts, journees, ordonnances, examens,
    ...((extra ?? {}) as Record<string, number>) } as Record<string, number>;
}

/** Jeu de valeurs (dataValueSet) prêt pour l'import DHIS2. */
export async function dataValueSet(db: SupabaseClient, clinicId: string, month: string) {
  const [{ data: clinic }, { data: maps }, values] = await Promise.all([
    db.from("clinics").select("name, dhis2_org_unit, facility_code").eq("id", clinicId).single(),
    db.from("dhis2_mappings").select("indicator, data_element, category_option_combo").eq("clinic_id", clinicId),
    monthlyValues(month, db, clinicId),
  ]);
  const map = new Map((maps ?? []).map((m) => [m.indicator, m]));
  const period = month.replace("-", "");
  const orgUnit = clinic?.dhis2_org_unit ?? "";
  const dataValues = INDICATORS.filter((i) => map.get(i.key)).map((i) => ({
    dataElement: map.get(i.key)!.data_element, period, orgUnit, value: String(values[i.key] ?? 0),
    ...(map.get(i.key)!.category_option_combo ? { categoryOptionCombo: map.get(i.key)!.category_option_combo } : {}),
    comment: i.label,
  }));
  return { period, orgUnit, establishment: clinic?.name ?? "", facilityCode: clinic?.facility_code ?? null, values,
    unmapped: INDICATORS.filter((i) => !map.get(i.key)).map((i) => i.key),
    payload: { completeDate: new Date().toISOString().slice(0, 10), period, orgUnit, dataValues } };
}

/** Mois précédent au format AAAA-MM. */
export function previousMonth(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

/** Rapport hebdomadaire SIMR au format dataValueSet (période « AAAAWnn »). */
export async function weeklyDataValueSet(db: SupabaseClient, clinicId: string, period: string) {
  const m = /^(\d{4})W(\d{1,2})$/.exec(period);
  if (!m) throw new Error("Semaine invalide");
  const [{ data: clinic }, { data: maps }, { data: rows, error }, { data: diseases }] = await Promise.all([
    db.from("clinics").select("name, dhis2_org_unit, facility_code").eq("id", clinicId).single(),
    db.from("dhis2_mappings").select("indicator, data_element, category_option_combo").eq("clinic_id", clinicId).like("indicator", "simr\\_%"),
    db.rpc("idsr_week_values", { p_clinic: clinicId, p_year: Number(m[1]), p_week: Number(m[2]) }),
    db.from("idsr_diseases").select("code, name").order("sort"),
  ]);
  if (error) throw new Error(`Rapport SIMR : ${error.message}`);
  const map = new Map((maps ?? []).map((x) => [x.indicator, x]));
  const names = new Map((diseases ?? []).map((d) => [d.code, d.name]));
  const p = `${m[1]}W${Number(m[2])}`;
  const orgUnit = clinic?.dhis2_org_unit ?? "";
  const values: Record<string, number> = {};
  const dataValues: { dataElement: string; period: string; orgUnit: string; value: string; categoryOptionCombo?: string; comment: string }[] = [];
  const unmapped: string[] = [];
  for (const r of (rows ?? []) as { disease_code: string; cas: number; deces: number }[]) {
    for (const what of ["cas", "deces"] as const) {
      const key = simrKey(r.disease_code, what);
      values[key] = Number(r[what]);
      const mm = map.get(key);
      if (!mm) { unmapped.push(key); continue; }
      dataValues.push({ dataElement: mm.data_element, period: p, orgUnit, value: String(values[key]), ...(mm.category_option_combo ? { categoryOptionCombo: mm.category_option_combo } : {}),
        comment: `${names.get(r.disease_code) ?? r.disease_code} : ${what === "cas" ? "cas" : "décès"}` });
    }
  }
  return { period: p, orgUnit, establishment: clinic?.name ?? "", facilityCode: clinic?.facility_code ?? null, values, unmapped,
    payload: { completeDate: new Date().toISOString().slice(0, 10), period: p, orgUnit, dataValues } };
}

/** Semaine épidémiologique ISO précédente au format DHIS2 (« 2026W47 »). */
export function previousWeekPeriod(now = new Date()) {
  const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 7));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}W${Math.ceil(((t.getTime() - y0.getTime()) / 86_400_000 + 1) / 7)}`;
}
