import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa } from "@/lib/format";
import { PURCHASING, PURCHASING_VIEW } from "@/lib/types";
import { ITEM_KIND, REQ_STATUS } from "@/lib/purchasing";
import { PurchasingNav } from "../../nav";
import { ApprovalTrail } from "@/components/approval-trail";
import { decideRequest, orderFromRequest } from "../../actions";

export const metadata = { title: "Demande d'achat" };
const OK: Record<string, string> = { envoyee: "Demande envoyée au service des achats.", approuvee: "Demande approuvée.", rejetee: "Demande rejetée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("purchase_requests")
    .select("*, department:departments(code, name), requester:profiles!purchase_requests_requested_by_fkey(full_name), decider:profiles!purchase_requests_decided_by_fkey(full_name), purchase_request_items(id, kind, label, quantity, estimated_price)")
    .eq("id", id).maybeSingle();
  if (!r || (!can(staff, PURCHASING_VIEW) && r.requested_by !== staff.id)) notFound();
  const items = (r.purchase_request_items ?? []) as { id: string; kind: string; label: string; quantity: number; estimated_price: number }[];
  const [{ data: sups }, { data: orders }] = await Promise.all([
    can(staff, PURCHASING) ? supabase.from("suppliers").select("id, name").order("name") : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase.from("purchase_orders").select("id, number").eq("request_id", id),
  ]);
  const dep = r.department as { code: string | null; name: string } | null;
  const who = (x: unknown) => (x as { full_name: string } | null)?.full_name ?? "—";
  const [{ count: inCircuit }, { count: circuitDone }] = await Promise.all([
    supabase.from("approvals").select("id", { count: "exact", head: true }).eq("object_type", "demande_achat").eq("object_id", id).eq("status", "en_attente"),
    supabase.from("approvals").select("id", { count: "exact", head: true }).eq("object_type", "demande_achat").eq("object_id", id).in("status", ["approuve", "rejete"]),
  ]);
  return (
    <>
      <PageHeader title={`Demande ${r.number}`} subtitle={`${dep?.name ?? "Sans service"} · ${who(r.requester)} · ${dateTimeFr(r.created_at)}`} />
      <PurchasingNav current="/achats/demandes" full={can(staff, PURCHASING_VIEW)} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="mb-6">
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <div><span className="text-muted">État :</span> <Badge tone={REQ_STATUS[r.status]?.tone}>{REQ_STATUS[r.status]?.label}</Badge>{r.urgent && <> <Badge tone="danger">Urgent</Badge></>}</div>
          <div><span className="text-muted">Souhaité pour le :</span> {r.needed_by ? dateFr(r.needed_by) : "—"}</div>
          <div className="sm:col-span-2"><span className="text-muted">Justification :</span> {r.justification}</div>
          {r.decided_at && <div className="sm:col-span-2"><span className="text-muted">Décision :</span> {who(r.decider)}, le {dateTimeFr(r.decided_at)}{r.decision_note ? ` — ${r.decision_note}` : ""}</div>}
          {(orders ?? []).length > 0 && <div><span className="text-muted">Commande :</span> {(orders ?? []).map((o) => <Link key={o.id} className="text-primary" href={`/achats/commandes/${o.id}`}>{o.number}</Link>)}</div>}
        </div>
      </Card>
      <Table head={["Nature", "Article", "Quantité", "Prix estimé", "Total"]}>
        {items.map((i) => <tr key={i.id}><Td className="text-sm">{ITEM_KIND[i.kind]}</Td><Td>{i.label}</Td><Td>{i.quantity}</Td><Td className="tabular-nums">{fcfa(i.estimated_price)}</Td><Td className="tabular-nums">{fcfa(i.quantity * Number(i.estimated_price))}</Td></tr>)}
      </Table>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {(inCircuit ?? 0) + (circuitDone ?? 0) > 0 && <Card title="Circuit de validation"><ApprovalTrail type="demande_achat" id={id} /></Card>}
        {r.status === "soumise" && !inCircuit && can(staff, ["admin", "direction", "achats"]) && (
          <Card title="Décision">
            <div className="flex flex-wrap gap-3">
              <form action={decideRequest.bind(null, id, true)}><Button data-approve-request>Approuver</Button></form>
              <form action={decideRequest.bind(null, id, false)} className="flex gap-2"><Input name="note" placeholder="Motif du rejet" /><Button variant="danger">Rejeter</Button></form>
            </div>
          </Card>)}
        {r.status === "approuvee" && can(staff, PURCHASING) && (
          <Card title="Passer la commande">
            {(sups ?? []).length === 0 ? <p className="text-sm text-muted">Ajoutez d&apos;abord un fournisseur (onglet Fournisseurs).</p> : (
              <form action={orderFromRequest.bind(null, id)} className="flex flex-wrap items-end gap-3">
                <Field label="Fournisseur"><Select name="supplier_id" required defaultValue="">{[<option key="" value="" disabled>Choisir…</option>, ...(sups ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)]}</Select></Field>
                <Button data-make-order>Créer le bon de commande</Button>
              </form>)}
          </Card>)}
      </div>
    </>
  );
}
