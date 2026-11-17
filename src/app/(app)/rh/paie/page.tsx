import Link from "next/link";
import { Badge, Button, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, todayISO } from "@/lib/format";
import { HR, HR_VIEW } from "@/lib/types";
import { RUN_STATUS, monthFr } from "@/lib/hr";
import { HrNav } from "../nav";
import { preparePayRun } from "../actions";

export const metadata = { title: "Paie" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(HR_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: runs } = await supabase.from("pay_runs").select("id, month, status, gross, net, employer_cost, payslips(count)").order("month", { ascending: false }).limit(36);
  return (
    <>
      <PageHeader title="Paie" subtitle="Paie mensuelle : IPRES, CSS, IPM, CFCE, impôt sur le revenu et TRIMF" />
      <HrNav current="/rh/paie" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {can(staff, HR) && (
        <Card title="Préparer une paie" className="mb-6">
          <form action={preparePayRun} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="month" defaultValue={todayISO().slice(0, 7)} className="rounded-lg border border-line px-3 py-2" /></label>
            <Button data-prepare>Préparer les bulletins</Button>
          </form>
          <p className="mt-2 text-xs text-muted">Un bulletin est créé pour chaque agent payé par l&apos;établissement, à partir de son contrat et de ses absences sans solde. Tant que la paie n&apos;est pas validée, on peut ajouter des éléments variables (gardes, heures supplémentaires, primes, avances) et relancer la préparation pour intégrer un nouvel agent.</p>
        </Card>)}
      <Table head={["Mois", "Bulletins", "Brut", "Net à payer", "Coût employeur", "État"]} empty="Aucune paie.">
        {(runs ?? []).map((r) => (
          <tr key={r.id}>
            <Td><Link className="font-semibold text-primary" href={`/rh/paie/${r.id}`}>{monthFr(r.month)}</Link></Td>
            <Td>{(r.payslips as unknown as { count: number }[])[0]?.count ?? 0}</Td>
            <Td className="tabular-nums">{fcfa(r.gross)}</Td><Td className="tabular-nums">{fcfa(r.net)}</Td><Td className="tabular-nums">{fcfa(r.employer_cost)}</Td>
            <Td><Badge tone={RUN_STATUS[r.status]?.tone}>{RUN_STATUS[r.status]?.label}</Badge></Td>
          </tr>))}
      </Table>
    </>
  );
}
