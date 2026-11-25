import Link from "next/link";
import { Badge, Card, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { REQ_STATUS, STORE_KEEPERS, STORE_VIEW } from "@/lib/store";
import { StoreNav } from "../nav";

export const metadata = { title: "Demandes au magasin" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const all = can(staff, STORE_VIEW);
  const supabase = await createClient();
  let q = supabase.from("requisitions").select("id, number, status, urgent, created_at, amount, department:departments(name), requester:profiles!requisitions_requested_by_fkey(full_name)").order("created_at", { ascending: false }).limit(200);
  if (sp.etat && REQ_STATUS[sp.etat]) q = q.eq("status", sp.etat);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; number: string; status: string; urgent: boolean; created_at: string; amount: number; department: { name: string } | null; requester: { full_name: string } | null }[];
  return (
    <>
      <PageHeader title={all ? "Demandes des services" : "Demandes de mon service au magasin"} actions={<LinkButton href="/logistique/demandes/nouvelle">+ Nouvelle demande</LinkButton>} />
      <StoreNav current="/logistique/demandes" keeper={can(staff, STORE_KEEPERS)} />
      {sp.ok === "annulee" && <Notice tone="ok">Demande annulée.</Notice>}
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/logistique/demandes" className={!sp.etat ? "font-semibold text-primary" : "text-muted"}>Toutes</Link>
        {Object.entries(REQ_STATUS).map(([k, v]) => <Link key={k} href={`?etat=${k}`} className={sp.etat === k ? "font-semibold text-primary" : "text-muted"}>{v.label}</Link>)}
      </div>
      <Card>
        <Table head={["N°", "Date", "Service", "Demandeur", "Montant", "État"]} empty="Aucune demande.">
          {rows.map((r) => (
            <tr key={r.id} data-req-row={r.number}>
              <Td><Link className="font-semibold text-primary" href={`/logistique/demandes/${r.id}`}>{r.number}</Link>{r.urgent && <span className="ml-2"><Badge tone="danger">Urgent</Badge></span>}</Td>
              <Td className="text-sm">{dateFr(r.created_at)}</Td>
              <Td className="text-sm">{r.department?.name}</Td>
              <Td className="text-sm">{r.requester?.full_name ?? "—"}</Td>
              <Td className="text-sm tabular-nums">{fcfa(r.amount)}</Td>
              <Td><Badge tone={REQ_STATUS[r.status].tone}>{REQ_STATUS[r.status].label}</Badge></Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
