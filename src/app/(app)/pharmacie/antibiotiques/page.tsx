import Link from "next/link";
import { Badge, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { AWARE } from "@/lib/antibiotics";
import { REASSESS } from "@/lib/pharma-clinical";
import { reassess } from "../clinical-actions";

export const metadata = { title: "Antibiotiques : réévaluation à 72 heures" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "medecin", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("prescription_items")
    .select("id, dose, frequency, duration_days, indication, drug:drugs!inner(dci, aware), prescription:prescriptions!inner(id, number, created_at, admission_id, status, patient:patients(first_name, last_name, file_number))")
    .not("drug.aware", "is", null).not("prescription.admission_id", "is", null).neq("prescription.status", "annulee").is("reassessed_at", null)
    .order("created_at", { ascending: true }).limit(300);
  type R = { id: string; dose: string; frequency: string; duration_days: number; indication: string | null; drug: { dci: string; aware: "acces" | "surveillance" | "reserve" };
    prescription: { id: string; number: string; created_at: string; patient: { first_name: string; last_name: string; file_number: string } } };
  const rows = (data ?? []) as unknown as R[];
  const h = (r: R) => Math.round((Date.now() - new Date(r.prescription.created_at).getTime()) / 3600000);
  const doctor = can(staff, ["admin", "medecin"]);
  return (
    <>
      <PageHeader title="Antibiotiques à réévaluer" subtitle="À 48–72 h : résultats microbiologiques, désescalade, relais oral, durée totale (bon usage des antibiotiques, OMS AWaRe)"
        actions={<LinkButton variant="secondary" href="/pharmacie/indicateurs">Indicateurs</LinkButton>} />
      {sp.ok && <Notice tone="ok">Réévaluation enregistrée.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Table head={["Depuis", "Patient", "Antibiotique", "Indication", doctor ? "Réévaluer" : ""]} empty="Aucun antibiotique hospitalier en attente de réévaluation.">
        {rows.map((r) => (
          <tr key={r.id} data-abx={r.drug.dci} data-late={h(r) >= 72 ? "1" : "0"}>
            <Td><span className={h(r) >= 72 ? "font-semibold text-danger" : ""}>{h(r)} h</span><div className="text-xs text-muted">{dateTimeFr(r.prescription.created_at)}</div></Td>
            <Td>{fullName(r.prescription.patient)}<div className="text-xs"><Link className="text-primary" href={`/prescriptions/${r.prescription.id}`}>{r.prescription.number}</Link></div></Td>
            <Td><b>{r.drug.dci}</b> <Badge tone={AWARE[r.drug.aware].tone}>{AWARE[r.drug.aware].label}</Badge><div className="text-xs text-muted">{r.dose} · {r.frequency} · {r.duration_days} j</div></Td>
            <Td>{r.indication ?? "—"}</Td>
            <Td>{doctor && (
              <form action={reassess.bind(null, r.prescription.id, r.id)} className="flex flex-wrap items-center gap-1">
                <input type="hidden" name="back" value="abx" />
                <Select name="decision" className="py-1 text-xs">{Object.entries(REASSESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
                <Input name="note" placeholder="Suite décidée" className="h-8 w-48 text-xs" />
                <Submit variant="secondary" className="px-2 py-1 text-xs" pendingText="…">OK</Submit>
              </form>)}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
