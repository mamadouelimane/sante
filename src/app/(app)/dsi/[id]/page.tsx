import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { DSI_APPROVAL_AREAS, DSI_AREAS, DSI_STATUS, type DsiArea } from "@/lib/dsi";
import { updateDsiRecord } from "../actions";

export const metadata = { title: "Dossier DSI" };
type EventRow = { id: number; event: keyof typeof DSI_STATUS; occurred_at: string; reason: string; actor: string };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ erreur?: string; ok?: string }>;
}) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const db = await createClient();
  const { data: record } = await db.from("dsi_records").select("*").eq("id", id).maybeSingle();
  if (!record) notFound();
  const area = record.area as DsiArea;
  const args = { p_area: area, p_department: record.department_id };
  const [canApprove, canWrite, events] = await Promise.all([
    db.rpc("dsi_allowed", { ...args, p_action: "approve" }),
    db.rpc("dsi_allowed", { ...args, p_action: "write" }),
    db.from("dsi_record_events").select("id, event, occurred_at, reason, actor").eq("record_id", id).order("id", { ascending: false }),
  ]);
  const requiresApproval = DSI_APPROVAL_AREAS.includes(area);
  const approve = record.status === "open" && requiresApproval && canApprove.data && record.created_by !== staff.id;
  const close = canWrite.data && (requiresApproval
    ? record.status === "approved" && record.decided_by !== staff.id
    : record.status === "open");
  return (
    <>
      <Link href="/dsi" className="mb-3 inline-block text-primary">Tous les dossiers DSI</Link>
      <PageHeader title={record.title} subtitle={`${DSI_AREAS[area]} · ${DSI_STATUS[record.status as keyof typeof DSI_STATUS]}`} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok && <Notice tone="ok">Décision enregistrée.</Notice>}
      <div className="grid gap-5">
        <Card title="Description"><p className="whitespace-pre-wrap">{record.details}</p></Card>
        {(approve || close) && <Card title={approve ? "Approuver le dossier" : "Clôturer le dossier"}>
          <form action={updateDsiRecord.bind(null, id)} className="flex items-end gap-3">
            <input type="hidden" name="status" value={approve ? "approved" : "closed"} />
            <Field label={approve ? "Motif d’approbation" : "Résultat et justification"}><Input name="reason" required minLength={3} maxLength={1000} /></Field>
            <Submit>{approve ? "Approuver" : "Clôturer"}</Submit>
          </form>
        </Card>}
        <Card title="Historique">
          {events.error ? <Notice tone="danger">Historique indisponible.</Notice> :
            <Table head={["Date UTC", "État", "Motif", "Agent"]} empty="Aucun événement.">
              {((events.data ?? []) as EventRow[]).map((event) => <tr key={event.id}>
                <Td>{event.occurred_at.slice(0, 16).replace("T", " ")}</Td><Td>{DSI_STATUS[event.event]}</Td><Td>{event.reason}</Td><Td>{event.actor}</Td>
              </tr>)}
            </Table>}
        </Card>
      </div>
    </>
  );
}
