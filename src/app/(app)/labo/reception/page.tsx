import Link from "next/link";
import { Badge, Card, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { REJECTION, SPECIMEN_STATUS, TUBE } from "@/lib/lab-quality";
import { receiveByScan, specimenStep } from "../actions";

export const metadata = { title: "Réception des prélèvements" };
export const dynamic = "force-dynamic";
type S = { id: string; barcode: string; tube: string; status: string; collected_at: string | null; created_at: string; order: { id: string; urgency: string; patient: { first_name: string; last_name: string; file_number: string } | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo"]);
  const sp = await searchParams;
  const { data } = await (await createClient()).from("lab_specimens").select("id, barcode, tube, status, collected_at, created_at, order:lab_orders(id, urgency, patient:patients(first_name, last_name, file_number))")
    .in("status", ["a_prelever", "preleve"]).order("created_at").limit(200);
  const rows = (data ?? []) as unknown as S[];
  return (
    <>
      <PageHeader title="Réception des prélèvements" subtitle="Scannez chaque tube à son arrivée ; un tube non conforme est refusé avec son motif et un nouveau prélèvement est demandé" actions={<LinkButton variant="secondary" href="/labo">Laboratoire</LinkButton>} />
      {sp.ok && <Notice tone="ok"><span data-ok={sp.ok}>{sp.ok === "recu" ? `Tube ${sp.tube ?? ""} réceptionné.` : "Enregistré."}</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card className="mb-6">
        <form action={receiveByScan} className="flex flex-wrap items-center gap-2" data-scan-tube>
          <Input name="scan" autoFocus placeholder="Code-barres du tube (S100123 ou P26-00012-S100123)" className="w-96" aria-label="Code-barres" />
          <Submit>Réceptionner</Submit>
        </form>
      </Card>
      <Card title={`En attente de réception (${rows.length})`}>
        <Table head={["Tube", "Patient", "Type", "Prélevé", "Priorité", ""]} empty="Aucun tube en attente.">
          {rows.map((s) => (
            <tr key={s.id} data-pending-tube={s.barcode}>
              <Td><Link className="font-mono font-semibold text-primary" href={`/labo/${s.order?.id}`}>{s.barcode}</Link><div><Badge tone={SPECIMEN_STATUS[s.status].tone}>{SPECIMEN_STATUS[s.status].label}</Badge></div></Td>
              <Td className="text-sm">{s.order?.patient ? fullName(s.order.patient) : "—"}<div className="text-xs text-muted">{s.order?.patient?.file_number}</div></Td>
              <Td className="text-sm">{TUBE[s.tube]}</Td><Td className="text-sm">{s.collected_at ? dateTimeFr(s.collected_at) : "—"}</Td>
              <Td>{s.order?.urgency === "urgent" ? <Badge tone="danger">Urgent</Badge> : "Routine"}</Td>
              <Td><form action={specimenStep.bind(null, s.id, "rejete", "/labo/reception")} className="flex gap-1"><Select name="reason" defaultValue="hemolyse" className="h-8 w-auto text-xs" aria-label="Motif">{Object.entries(REJECTION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><Submit variant="ghost" className="h-8 px-2 py-0 text-xs">Refuser</Submit></form></Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
