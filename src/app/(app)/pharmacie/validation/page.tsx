import Link from "next/link";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";

export const metadata = { title: "Analyse pharmaceutique" };
export const dynamic = "force-dynamic";

export default async function Page() {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { data } = await supabase.from("prescriptions")
    .select("id, number, created_at, admission_id, analysis_required, status, patient:patients(first_name, last_name, file_number), prescriber:profiles!prescriptions_prescriber_id_fkey(full_name), items:prescription_items(id, drug:drugs(dci, high_risk, narcotic, aware))")
    .eq("pharma_status", "a_analyser").neq("status", "annulee").order("analysis_required", { ascending: false }).order("created_at").limit(200);
  type R = { id: string; number: string; created_at: string; admission_id: string | null; analysis_required: boolean; patient: { first_name: string; last_name: string; file_number: string };
    prescriber: { full_name: string } | null; items: { id: string; drug: { dci: string; high_risk: boolean; narcotic: boolean; aware: string | null } }[] };
  const rows = (data ?? []) as unknown as R[];
  return (
    <>
      <PageHeader title="Analyse pharmaceutique" subtitle="Ordonnances à valider : priorité aux stupéfiants, antibiotiques de réserve et médicaments à haut risque à l'hôpital"
        actions={<><LinkButton variant="secondary" href="/pharmacie/indicateurs">Indicateurs</LinkButton><LinkButton variant="secondary" href="/pharmacie">Pharmacie</LinkButton></>} />
      <Table head={["Priorité", "Ordonnance", "Patient", "Médicaments", "Prescripteur"]} empty="Aucune ordonnance à analyser.">
        {rows.map((r) => (
          <tr key={r.id} data-queue={r.number}>
            <Td>{r.analysis_required ? <Badge tone="danger">Obligatoire</Badge> : <Badge>Courante</Badge>}{r.admission_id && <div className="text-xs text-muted">Hospitalisation</div>}</Td>
            <Td><Link className="font-semibold text-primary" href={`/prescriptions/${r.id}`}>{r.number}</Link><div className="text-xs text-muted">{dateTimeFr(r.created_at)}</div></Td>
            <Td>{fullName(r.patient)}<div className="text-xs text-muted">{r.patient.file_number}</div></Td>
            <Td className="text-sm">{r.items.map((i) => <span key={i.id} className="mr-2">{i.drug.dci}{i.drug.narcotic ? " (stupéfiant)" : i.drug.aware === "reserve" ? " (réserve)" : i.drug.high_risk ? " (haut risque)" : ""}</span>)}</Td>
            <Td>{r.prescriber?.full_name ?? "—"}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
