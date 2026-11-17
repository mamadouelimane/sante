import Link from "next/link";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { PURCHASING, PURCHASING_VIEW } from "@/lib/types";
import { PO_STATUS } from "@/lib/purchasing";
import { PurchasingNav } from "../nav";

export const metadata = { title: "Bons de commande" };
type O = { id: string; number: string; order_date: string; expected_date: string | null; status: string; total: number; supplier: { name: string } | null; department: { code: string | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("purchase_orders").select("id, number, order_date, expected_date, status, total, supplier:suppliers(name), department:departments(code)").order("created_at", { ascending: false }).limit(300);
  if (sp.etat) q = q.eq("status", sp.etat);
  const { data } = await q;
  return (
    <>
      <PageHeader title="Bons de commande" actions={can(staff, PURCHASING) ? <LinkButton href="/achats/commandes/nouvelle">Nouveau bon de commande</LinkButton> : undefined} />
      <PurchasingNav current="/achats/commandes" full />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">{[["", "Toutes"], ...Object.entries(PO_STATUS).map(([k, v]) => [k, v.label])].map(([k, l]) => (
        <Link key={k} href={k ? `?etat=${k}` : "?"} className={`rounded-full border px-3 py-1 ${(sp.etat ?? "") === k ? "border-primary bg-primary text-white" : "border-line"}`}>{l}</Link>))}</div>
      <Table head={["N°", "Date", "Fournisseur", "Service", "Montant", "Livraison prévue", "État"]} empty="Aucune commande.">
        {((data ?? []) as unknown as O[]).map((o) => (
          <tr key={o.id} data-order={o.number}>
            <Td><Link className="font-semibold text-primary" href={`/achats/commandes/${o.id}`}>{o.number}</Link></Td><Td>{dateFr(o.order_date)}</Td>
            <Td>{o.supplier?.name}</Td><Td className="text-sm">{o.department?.code ?? "—"}</Td><Td className="tabular-nums">{fcfa(o.total)}</Td>
            <Td>{o.expected_date ? dateFr(o.expected_date) : "—"}</Td><Td><Badge tone={PO_STATUS[o.status]?.tone}>{PO_STATUS[o.status]?.label}</Badge></Td>
          </tr>))}
      </Table>
    </>
  );
}
