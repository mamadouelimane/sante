import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { PURCHASING_VIEW } from "@/lib/types";
import { REQ_STATUS } from "@/lib/purchasing";
import { PurchasingNav } from "../nav";

export const metadata = { title: "Demandes d'achat" };
type R = { id: string; number: string; created_at: string; status: string; urgent: boolean; justification: string;
  department: { code: string | null; name: string } | null; requester: { full_name: string } | null; purchase_request_items: { quantity: number; estimated_price: number }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const full = can(staff, PURCHASING_VIEW);
  const supabase = await createClient();
  let q = supabase.from("purchase_requests").select("id, number, created_at, status, urgent, justification, department:departments(code, name), requester:profiles!purchase_requests_requested_by_fkey(full_name), purchase_request_items(quantity, estimated_price)")
    .order("created_at", { ascending: false }).limit(300);
  if (!full) q = q.eq("requested_by", staff.id);
  if (sp.etat) q = q.eq("status", sp.etat);
  const { data } = await q;
  const rows = (data ?? []) as unknown as R[];
  return (
    <>
      <PageHeader title={full ? "Demandes d'achat" : "Mes demandes d'achat"} subtitle="Les services expriment leurs besoins ; les achats les transforment en commandes"
        actions={<LinkButton href="/achats/demandes/nouvelle">Nouvelle demande</LinkButton>} />
      <PurchasingNav current="/achats/demandes" full={full} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {full && <div className="mb-4 flex flex-wrap gap-2 text-sm">{[["", "Toutes"], ...Object.entries(REQ_STATUS).map(([k, v]) => [k, v.label])].map(([k, l]) => (
        <Link key={k} href={k ? `?etat=${k}` : "?"} className={`rounded-full border px-3 py-1 ${(sp.etat ?? "") === k ? "border-primary bg-primary text-white" : "border-line"}`}>{l}</Link>))}</div>}
      <Table head={["N°", "Date", "Service", "Demandeur", "Objet", "Estimation", "État"]} empty="Aucune demande.">
        {rows.map((r) => (
          <tr key={r.id} data-request={r.number}>
            <Td><Link className="font-semibold text-primary" href={`/achats/demandes/${r.id}`}>{r.number}</Link>{r.urgent && <Badge tone="danger">Urgent</Badge>}</Td>
            <Td>{dateFr(r.created_at)}</Td><Td className="text-sm">{r.department?.code ?? r.department?.name ?? "—"}</Td><Td className="text-sm">{r.requester?.full_name ?? "—"}</Td>
            <Td className="max-w-xs truncate text-sm">{r.justification}</Td>
            <Td className="tabular-nums">{fcfa(r.purchase_request_items.reduce((s, i) => s + i.quantity * Number(i.estimated_price), 0))}</Td>
            <Td><Badge tone={REQ_STATUS[r.status]?.tone}>{REQ_STATUS[r.status]?.label}</Badge></Td>
          </tr>))}
      </Table>
    </>
  );
}
