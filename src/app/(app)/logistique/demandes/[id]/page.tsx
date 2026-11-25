import { notFound } from "next/navigation";
import { Badge, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa } from "@/lib/format";
import { REQ_STATUS, STORE_KEEPERS, qty } from "@/lib/store";
import { ApprovalTrail } from "@/components/approval-trail";
import { StoreNav } from "../../nav";
import { cancelRequisition, deliverRequisition, receiveRequisition } from "../../actions";

export const metadata = { title: "Demande au magasin" };
const OK: Record<string, string> = { envoyee: "Demande envoyée.", livree: "Livraison enregistrée : le stock est mis à jour et le service est prévenu.", recue: "Réception confirmée.", annulee: "Demande annulée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const keeper = can(staff, STORE_KEEPERS);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("requisitions").select("*, department:departments(name), store:stores(name), requester:profiles!requisitions_requested_by_fkey(full_name), deliverer:profiles!requisitions_delivered_by_fkey(full_name), receiver:profiles!requisitions_received_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!r) notFound();
  const [{ data: items }, { data: stock }] = await Promise.all([
    supabase.from("requisition_items").select("id, qty_requested, qty_delivered, article:articles(id, code, name, unit, unit_cost)").eq("requisition_id", id),
    supabase.from("store_stock").select("article_id, quantity").eq("store_id", r.store_id),
  ]);
  const avail = new Map((stock ?? []).map((s) => [s.article_id, Number(s.quantity)]));
  const lines = (items ?? []) as unknown as { id: string; qty_requested: number; qty_delivered: number; article: { id: string; code: string; name: string; unit: string; unit_cost: number } }[];
  const st = REQ_STATUS[r.status];
  const deliver = keeper && r.status === "validee";
  const mine = r.requested_by === staff.id;
  return (
    <>
      <PageHeader title={`Demande ${r.number}`} subtitle={`${(r.department as { name: string }).name} · ${(r.store as { name: string }).name} · ${dateTimeFr(r.created_at)}`} />
      <StoreNav current="/logistique/demandes" keeper={keeper} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-2" data-req-status={r.status}>
        <Badge tone={st.tone}>{st.label}</Badge>{r.urgent && <Badge tone="danger">Urgent</Badge>}
        <span className="text-sm text-muted">Demandé par {(r.requester as { full_name: string } | null)?.full_name ?? "—"}{r.needed_by ? ` · souhaité pour le ${dateFr(r.needed_by)}` : ""} · {fcfa(r.amount)}</span>
      </div>
      {r.note && <p className="mb-4 text-sm">{r.note}</p>}
      {r.decision_note && r.status === "rejetee" && <Notice tone="danger">Motif du refus : {r.decision_note}</Notice>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="Articles">
          <form action={deliverRequisition.bind(null, id)} data-deliver-form>
            <Table head={["Article", "Demandé", ...(deliver ? ["En stock", "À livrer"] : ["Livré"]), "Valeur"]}>
              {lines.map((l) => {
                const a = avail.get(l.article.id) ?? 0;
                return (
                  <tr key={l.id}>
                    <Td>{l.article.name}<div className="text-xs text-muted">{l.article.code}</div></Td>
                    <Td className="tabular-nums">{qty(l.qty_requested)} {l.article.unit}</Td>
                    {deliver ? (<>
                      <Td className={`tabular-nums ${a < Number(l.qty_requested) ? "font-semibold text-danger" : ""}`}>{qty(a)}</Td>
                      <Td><input name={`deliver_${l.id}`} defaultValue={Math.min(a, Number(l.qty_requested))} inputMode="decimal" className="h-9 w-24 rounded-[10px] border border-line-strong px-2 text-sm tabular-nums" aria-label={`À livrer ${l.article.name}`} /></Td>
                    </>) : <Td className="tabular-nums">{r.status === "livree" || r.status === "receptionnee" ? `${qty(l.qty_delivered)} ${l.article.unit}` : "—"}</Td>}
                    <Td className="tabular-nums text-sm">{fcfa(Number(l.qty_requested) * l.article.unit_cost)}</Td>
                  </tr>);
              })}
            </Table>
            {deliver && <div className="mt-4 flex items-center gap-3"><Submit data-deliver>Livrer au service</Submit><span className="text-xs text-muted">Une quantité inférieure livre en partie ; le reliquat fait l&apos;objet d&apos;une nouvelle demande.</span></div>}
          </form>
        </Card>
        <div className="flex flex-col gap-4">
          <Card title="Circuit">
            <ApprovalTrail type="demande_interne" id={id} />
            <ol className="mt-3 space-y-1 text-sm">
              {r.delivered_at && <li>Livrée le {dateTimeFr(r.delivered_at)} par {(r.deliverer as { full_name: string } | null)?.full_name}</li>}
              {r.received_at && <li>Reçue le {dateTimeFr(r.received_at)} par {(r.receiver as { full_name: string } | null)?.full_name}</li>}
            </ol>
          </Card>
          {r.status === "livree" && <form action={receiveRequisition.bind(null, id)}><Submit className="w-full" data-receive>Confirmer la réception dans le service</Submit></form>}
          {["en_validation", "validee"].includes(r.status) && (mine || keeper) && <form action={cancelRequisition.bind(null, id)}><Submit variant="ghost" className="w-full">Annuler la demande</Submit></form>}
        </div>
      </div>
    </>
  );
}
