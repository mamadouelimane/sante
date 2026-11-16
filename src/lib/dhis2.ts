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

export async function monthlyValues(month: string) {
  const supabase = await createClient();
  const start = `${month}-01`;
  const d = new Date(`${start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1);
  const end = d.toISOString().slice(0, 10);
  const c = async (t: string, f: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const { count } = await f(supabase.from(t).select("id", { count: "exact", head: true }));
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
    supabase.from("admissions").select("admitted_at, discharged_at").lt("admitted_at", end).or(`discharged_at.is.null,discharged_at.gte.${start}`),
  ]);
  // journées : part de chaque séjour comprise dans le mois (toute journée entamée compte)
  const s0 = Date.parse(start), s1 = Math.min(Date.parse(end), Date.now());
  const journees = (stays.data ?? []).reduce((sum, a) => {
    const from = Math.max(s0, Date.parse(a.admitted_at)), to = Math.min(s1, a.discharged_at ? Date.parse(a.discharged_at) : s1);
    return sum + (to > from ? Math.max(1, Math.ceil((to - from) / 86_400_000)) : 0);
  }, 0);
  return { consultations, nouveaux_patients: nouveaux, urgences, urgences_graves: graves, admissions, sorties, deces, transferts, journees, ordonnances, examens } as Record<string, number>;
}
