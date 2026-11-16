import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, days, fullName } from "@/lib/format";
import { WARD_ROLES } from "@/lib/types";

export const metadata = { title: "Fiche de secours" };

/** Mode dégradé : à imprimer chaque jour (ou avant une coupure) pour garder l'essentiel sans réseau. */
export default async function Page() {
  const staff = await requireRole([...WARD_ROLES, "direction", "pharmacie"]);
  const supabase = await createClient();
  const { data } = await supabase.from("admissions")
    .select("id, admitted_at, diagnosis, reason, ward:wards(name), bed:beds(number), patient:patients(id, first_name, last_name, file_number, birth_date, allergies, conditions, blood_group), prescriptions(status, items:prescription_items(dose, frequency, route, drug:drugs(dci, strength)))")
    .eq("status", "en_cours").order("ward_id");
  type R = { id: string; admitted_at: string; diagnosis: string | null; reason: string | null; ward: { name: string } | null; bed: { number: string } | null;
    patient: { id: string; first_name: string; last_name: string; file_number: string; birth_date: string | null; allergies: string[]; conditions: string[]; blood_group: string | null } | null;
    prescriptions: { status: string; items: { dose: string; frequency: string; route: string; drug: { dci: string; strength: string | null } }[] }[] };
  const rows = ((data ?? []) as unknown as R[]).filter((r) => r.patient);
  return (
    <div>
      <div className="no-print mb-4 flex items-center justify-between">
        <p className="text-sm text-muted">À imprimer chaque jour et en cas de coupure annoncée : allergies, traitements et lits de tous les patients hospitalisés.</p>
        <PrintButton />
      </div>
      <article className="print-area rounded-xl border border-line bg-white p-6 text-xs">
        <PrintHeader clinic={staff.clinic} title="FICHE DE SECOURS — PATIENTS HOSPITALISÉS" />
        <p className="mb-3">Éditée le {dateTimeFr(new Date())} · {rows.length} patient(s)</p>
        <table className="w-full border-collapse text-left">
          <thead><tr className="border-b-2 border-ink"><th className="py-1">Unité / lit</th><th>Patient</th><th>Allergies</th><th>Antécédents / groupe</th><th>Diagnostic</th><th>Traitement en cours</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-line align-top" data-secours={r.patient!.file_number}>
                <td className="py-1 pr-2">{r.ward?.name}<br /><b>{r.bed?.number ?? "—"}</b></td>
                <td className="pr-2"><b>{fullName(r.patient)}</b><br />{r.patient!.file_number}{age(r.patient!.birth_date) !== null ? ` · ${age(r.patient!.birth_date)} ans` : ""}<br />J{days(r.admitted_at)}</td>
                <td className="pr-2 font-bold text-danger">{(r.patient!.allergies ?? []).join(", ") || "Aucune connue"}</td>
                <td className="pr-2">{(r.patient!.conditions ?? []).join(", ") || "—"}{r.patient!.blood_group ? ` · ${r.patient!.blood_group}` : ""}</td>
                <td className="pr-2">{r.diagnosis ?? r.reason ?? "—"}</td>
                <td>{r.prescriptions.filter((p) => p.status !== "annulee").flatMap((p) => p.items).map((i, k) => <div key={k}>{i.drug.dci} {i.drug.strength ?? ""} — {i.dose}, {i.route}, {i.frequency}</div>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>
    </div>
  );
}
