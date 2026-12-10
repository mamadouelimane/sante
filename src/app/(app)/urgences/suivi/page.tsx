import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { dateFr, todayISO } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLINICAL } from "@/lib/types";

export default async function Page() {
  const staff = await requireRole(CLINICAL);
  const db = await createClient();
  const { data, error } = await db.from("er_discharge_followups").select("id, visit_id, subject, due_on")
    .eq("assigned_to", staff.id).is("closed_at", null).order("due_on").limit(100);
  const today = todayISO();
  return <>
    <PageHeader title="Mes suivis après passage aux urgences"
      actions={<LinkButton variant="secondary" href="/urgences">Urgences</LinkButton>} />
    {error ? <Notice tone="danger">Les suivis sont indisponibles.</Notice> :
      <Table head={["Résultat ou action à suivre", "Échéance"]} empty="Aucun suivi ouvert qui vous soit attribué.">
        {(data ?? []).map((task) => <tr key={task.id}>
          <Td><Link className="text-primary underline" href={`/urgences/${task.visit_id}#suivi`}>{task.subject}</Link></Td>
          <Td><Badge tone={task.due_on < today ? "danger" : "neutral"}>{dateFr(task.due_on)}</Badge></Td>
        </tr>)}
      </Table>}
  </>;
}
