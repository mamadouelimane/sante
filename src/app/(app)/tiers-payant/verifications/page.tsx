import Link from "next/link";
import { Badge, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { COVERAGE_RESULT, MODE_LABEL } from "@/lib/national";

export const metadata = { title: "Vérifications des droits" };

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((100 * a) / b)} %` : "—");

export default async function Page() {
  await requireRole(["admin", "direction", "caisse", "comptable", "accueil"]);
  const supabase = await createClient();
  const [{ data: k }, { data: recent }] = await Promise.all([
    supabase.rpc("national_link_indicators", { p_days: 30 }),
    supabase.from("coverage_checks").select("id, mode, result, rate, error, checked_at, patient_id, patient:patients(first_name, last_name, file_number), payer:payers(name)").order("checked_at", { ascending: false }).limit(50),
  ]);
  const i = (k ?? {}) as Record<string, number>;
  type R = { id: string; mode: string; result: string; rate: number | null; error: string | null; checked_at: string; patient_id: string; patient: { first_name: string; last_name: string; file_number: string } | null; payer: { name: string } | null };
  return (
    <>
      <PageHeader title="Vérifications des droits et registre national" subtitle="30 derniers jours" actions={<Link className="text-sm text-primary" href="/tiers-payant">Tiers payant</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-indicateurs>
        <Stat label="Vérifications de droits" value={i.verifications ?? 0} hint={`${i.ouverts ?? 0} ouverts · ${i.fermes ?? 0} fermés · ${i.inconnus ?? 0} inconnus · ${i.erreurs ?? 0} échecs`} />
        <Stat label="Patients CSU vérifiés depuis moins de 30 jours" value={pct(i.patients_csu_verifies ?? 0, i.patients_csu ?? 0)} hint={`${i.patients_csu_verifies ?? 0} sur ${i.patients_csu ?? 0}`} />
        <Stat label="Factures CSU émises sans vérification" value={i.factures_csu_sans_verification ?? 0} hint={`sur ${i.factures_csu ?? 0} factures CSU — risque de rejet`} />
        <Stat label="Dossiers rattachés au registre national" value={pct(i.patients_rattaches ?? 0, i.patients_total ?? 0)} hint={`${i.patients_rattaches ?? 0} sur ${i.patients_total ?? 0} · ${i.echanges_registre ?? 0} échanges`} />
      </div>
      <p className="mb-3 text-sm text-muted">
        Saisies manuelles d&apos;attestation : {i.manuelles ?? 0}{i.delai_median_ms ? ` · temps de réponse médian du service : ${Math.round(i.delai_median_ms)} ms` : ""}
      </p>
      <Table head={["Date", "Patient", "Organisme", "Mode", "Résultat"]} empty="Aucune vérification.">
        {((recent ?? []) as unknown as R[]).map((r) => (
          <tr key={r.id}>
            <Td>{dateTimeFr(r.checked_at)}</Td>
            <Td><Link className="text-primary" href={`/patients/${r.patient_id}/droits`}>{r.patient ? `${fullName(r.patient)} · ${r.patient.file_number}` : "—"}</Link></Td>
            <Td>{r.payer?.name ?? "—"}</Td><Td>{MODE_LABEL[r.mode]}</Td>
            <Td><Badge tone={COVERAGE_RESULT[r.result]?.tone}>{COVERAGE_RESULT[r.result]?.label}</Badge>{r.result === "ouverts" && r.rate !== null ? ` ${r.rate} %` : ""}{r.error ? <span className="ml-2 text-xs text-muted">{r.error}</span> : null}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
