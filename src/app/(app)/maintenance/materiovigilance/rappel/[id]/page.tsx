import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { VIGILANCE_VIEW } from "@/lib/materiovigilance";
import { matches } from "@/lib/recall-match";
import { MaintenanceNav } from "../../../nav";
import { recordRecallAction } from "../../../vigilance-actions";

export const metadata = { title: "Alerte fabricant" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...VIGILANCE_VIEW]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("device_recalls").select("*").eq("id", id).maybeSingle();
  if (!r) notFound();
  const [{ data: eqs }, { data: acts }] = await Promise.all([
    supabase.from("equipment").select("id, name, inventory_number, brand, model, location, status").neq("status", "reforme"),
    supabase.from("device_recall_actions").select("equipment_id, done_on, action, by:profiles!device_recall_actions_done_by_fkey(full_name)").eq("recall_id", id),
  ]);
  const concerned = (eqs ?? []).filter((e) => matches(e, r));
  const act = (eid: string) => ((acts ?? []) as unknown as { equipment_id: string; done_on: string; action: string; by: { full_name: string } | null }[]).find((a) => a.equipment_id === eid);
  return (
    <>
      <PageHeader title={r.title} subtitle={`${r.manufacturer} · ${r.model}${r.reference ? ` · ${r.reference}` : ""} · ${dateFr(r.issued_on)}${r.source ? ` · ${r.source}` : ""}`} actions={<Link className="text-sm text-primary" href="/maintenance/materiovigilance">← Matériovigilance</Link>} />
      <MaintenanceNav current="/maintenance/materiovigilance" />
      {sp.ok && <Notice tone="ok">Mesure enregistrée.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card className="mb-6"><p className="text-sm"><b>Mesure demandée :</b> {r.action_required}</p></Card>
      <h2 className="mb-2 text-base font-semibold">Équipements du parc concernés ({concerned.length})</h2>
      <Table head={["Équipement", "Lieu", "Mesure prise"]} empty="Aucun équipement de ce modèle dans le parc (vérifiez que la marque et le modèle sont renseignés dans les fiches).">
        {concerned.map((e) => {
          const a = act(e.id);
          return (
            <tr key={e.id} data-concerne={e.inventory_number ?? e.id}>
              <Td><Link className="text-primary" href={`/maintenance/equipements/${e.id}`}>{e.name}</Link><div className="text-xs text-muted">{e.inventory_number} · {e.brand} {e.model}</div></Td><Td>{e.location}</Td>
              <Td>{a ? <><Badge tone="ok">Fait le {dateFr(a.done_on)}</Badge> <span className="text-sm">{a.action}</span></> : can(staff, ["admin", "technique", "qualite"]) ? (
                <form action={recordRecallAction.bind(null, id, e.id)} className="flex gap-2"><Input name="action" placeholder="Mesure réalisée" className="w-72" required /><Button variant="secondary">Enregistrer</Button></form>) : <Badge tone="warn">À faire</Badge>}</Td>
            </tr>);
        })}
      </Table>
    </>
  );
}
