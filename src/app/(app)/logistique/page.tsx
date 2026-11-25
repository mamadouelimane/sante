import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Button, Card, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { REQ_STATUS, STORE_KEEPERS, STORE_VIEW, qty } from "@/lib/store";
import { StoreNav } from "./nav";
import { reorder } from "./actions";

export const metadata = { title: "Magasin central" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  if (!can(staff, STORE_VIEW)) redirect("/logistique/demandes");
  const keeper = can(staff, STORE_KEEPERS);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: stock }, { data: reqs }, { data: low }, { count: pending }] = await Promise.all([
    supabase.from("store_stock").select("quantity, article:articles(unit_cost)"),
    supabase.from("requisitions").select("id, number, status, urgent, created_at, needed_by, amount, department:departments(name)").in("status", ["validee", "en_validation"]).order("urgent", { ascending: false }).order("created_at").limit(50),
    supabase.rpc("reorder_suggestions"),
    supabase.from("requisitions").select("id", { count: "exact", head: true }).eq("status", "validee"),
  ]);
  const value = ((stock ?? []) as unknown as { quantity: number; article: { unit_cost: number } | null }[]).reduce((s, x) => s + Number(x.quantity) * (x.article?.unit_cost ?? 0), 0);
  const lows = (low ?? []) as { article_id: string; code: string; name: string; unit: string; stock: number; min_qty: number; suggested: number; unit_cost: number; on_order: number }[];
  const list = (reqs ?? []) as unknown as { id: string; number: string; status: string; urgent: boolean; created_at: string; needed_by: string | null; amount: number; department: { name: string } | null }[];
  return (
    <>
      <PageHeader title="Magasin central" subtitle="Approvisionnement commun de tous les services de l'hôpital" actions={<LinkButton href="/logistique/demandes/nouvelle">+ Demande au magasin</LinkButton>} />
      <StoreNav current="/logistique" keeper={keeper} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-store-stats>
        <Stat label="Valeur du stock" value={fcfa(value)} hint="au coût moyen pondéré" />
        <Stat label="Demandes à préparer" value={pending ?? 0} />
        <Stat label="Demandes en validation" value={list.filter((r) => r.status === "en_validation").length} />
        <Stat label="Articles sous le seuil" value={lows.length} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Demandes des services">
          <Table head={["N°", "Service", "Montant", "État"]} empty="Aucune demande en cours.">
            {list.map((r) => (
              <tr key={r.id} data-store-req={r.status}>
                <Td><Link className="font-semibold text-primary" href={`/logistique/demandes/${r.id}`}>{r.number}</Link>{r.urgent && <span className="ml-2"><Badge tone="danger">Urgent</Badge></span>}<div className="text-xs text-muted">{dateFr(r.created_at)}{r.needed_by ? ` · pour le ${dateFr(r.needed_by)}` : ""}</div></Td>
                <Td className="text-sm">{r.department?.name}</Td>
                <Td className="text-sm tabular-nums">{fcfa(r.amount)}</Td>
                <Td><Badge tone={REQ_STATUS[r.status].tone}>{REQ_STATUS[r.status].label}</Badge></Td>
              </tr>))}
          </Table>
        </Card>
        <Card title="Réapprovisionnement : articles sous le seuil">
          {lows.length === 0 ? <p className="text-sm text-muted">Tous les articles sont au-dessus de leur seuil.</p> : (
            <form action={reorder} data-reorder>
              <Table head={["", "Article", "Stock / seuil", "Déjà commandé", "À commander"]}>
                {lows.map((a) => (
                  <tr key={a.article_id}>
                    <Td><input type="checkbox" name="pick" value={a.article_id} defaultChecked aria-label={`Commander ${a.name}`} disabled={!keeper} /></Td>
                    <Td><Link className="font-semibold text-primary" href={`/logistique/articles/${a.article_id}`}>{a.name}</Link><div className="text-xs text-muted">{a.code}</div></Td>
                    <Td className={`text-sm tabular-nums ${Number(a.stock) === 0 ? "font-semibold text-danger" : "text-warn"}`}>{qty(a.stock)} / {qty(a.min_qty)} {a.unit}</Td>
                    <Td className="text-sm tabular-nums">{qty(a.on_order)}</Td>
                    <Td><input name={`q_${a.article_id}`} defaultValue={Math.ceil(Number(a.suggested))} inputMode="numeric" className="h-9 w-20 rounded-[10px] border border-line-strong px-2 text-sm tabular-nums" aria-label={`Quantité ${a.name}`} /></Td>
                  </tr>))}
              </Table>
              {keeper && <Button className="mt-4">Créer la demande d&apos;achat</Button>}
              <p className="mt-2 text-xs text-muted">La demande d&apos;achat suit le circuit habituel (validation, bon de commande, réception) ; à la réception, les articles entrent au magasin.</p>
            </form>)}
        </Card>
      </div>
    </>
  );
}
