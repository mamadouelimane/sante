import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "./supabase/server";

// Indicateurs mensuels transmis à l'entrepôt national (DHIS2, EDS-SN).
export const INDICATORS: { key: string; label: string }[] = [
  { key: "consultations", label: "Consultations externes réalisées" },
  { key: "nouveaux_patients", label: "Nouveaux dossiers patients" },
  { key: "urgences", label: "Passages aux urgences" },
  { key: "urgences_graves", label: "Passages aux urgences triés N1 ou N2" },
  { key: "admissions", label: "Admissions en hospitalisation" },
  { key: "sorties", label: "Sorties d'hospitalisation (vivants)" },
  { key: "deces", label: "Décès en hospitalisation" },
  { key: "transferts", label: "Transferts vers une autre structure" },
  { key: "journees", label: "Journées d'hospitalisation" },
  { key: "ordonnances", label: "Ordonnances délivrées" },
  { key: "examens", label: "Demandes d'examens validées" },
];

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
  return { consultations, nouveaux_patients: nouveaux, urgences, urgences_graves: graves, admissions, sorties, deces, transferts, journees, ordonnances, examens } as Record<string, number>;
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
