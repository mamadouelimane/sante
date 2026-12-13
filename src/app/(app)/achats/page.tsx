import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { PURCHASING, PURCHASING_VIEW } from "@/lib/types";
import { PO_STATUS } from "@/lib/purchasing";
import { PurchasingNav } from "./nav";

export const metadata = { title: "Achats" };
type O = { id: string; number: string; status: string; total: number; expected_date: string | null; supplier: { name: string } | null };

export default async function Page() {
  const staff = await getStaff();
  if (!can(staff, PURCHASING_VIEW)) redirect("/achats/demandes");
  const supabase = await createClient();
  const t = todayISO();
  const [{ count: toDecide }, { data: visa }, { data: open }, { data: recv }] = await Promise.all([
    supabase.from("purchase_requests").select("id", { count: "exact", head: true }).eq("status", "soumise"),
    supabase.from("purchase_orders").select("id, number, status, total, expected_date, supplier:suppliers(name)").eq("status", "a_approuver"),
    supabase.from("purchase_orders").select("id, number, status, total, expected_date, supplier:suppliers(name)").in("status", ["envoye", "partiel"]).order("expected_date", { nullsFirst: false }),
    supabase.from("purchase_orders").select("id, total").in("status", ["approuve", "envoye", "partiel"]),
  ]);
  const late = ((open ?? []) as unknown as O[]).filter((o) => o.expected_date && o.expected_date < t);
  const row = (o: O) => (
    <tr key={o.id}><Td><Link className="font-semibold text-primary" href={`/achats/commandes/${o.id}`}>{o.number}</Link></Td><Td>{o.supplier?.name}</Td>
      <Td className="tabular-nums">{fcfa(o.total)}</Td><Td className={o.expected_date && o.expected_date < t ? "font-semibold text-danger" : ""}>{o.expected_date ? dateFr(o.expected_date) : "—"}</Td>
      <Td><Badge tone={PO_STATUS[o.status]?.tone}>{PO_STATUS[o.status]?.label}</Badge></Td></tr>);
  return (
    <>
      <PageHeader title="Achats et approvisionnement" subtitle="Demandes des services, commandes, réceptions et rapprochement des factures"
        actions={can(staff, PURCHASING) ? <LinkButton href="/achats/commandes/nouvelle">Nouveau bon de commande</LinkButton> : undefined} />
      <PurchasingNav current="/achats" full />
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-kpis>
        <Stat label="Demandes à traiter" value={toDecide ?? 0} />
        <Stat label="Commandes à viser" value={(visa ?? []).length} />
        <Stat label="Livraisons attendues" value={(open ?? []).length} hint={late.length ? `${late.length} en retard` : undefined} />
        <Stat label="Montant engagé (commandes en cours)" value={fcfa((recv ?? []).reduce((s, o) => s + Number(o.total), 0))} />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="min-w-0"><h2 className="mb-3 text-lg font-bold">En attente du visa de la direction</h2>
          <Table head={["N°", "Fournisseur", "Montant", "Livraison", "État"]} empty="Aucune commande à viser.">{((visa ?? []) as unknown as O[]).map(row)}</Table></div>
        <div className="min-w-0"><h2 className="mb-3 text-lg font-bold">Livraisons attendues</h2>
          <Table head={["N°", "Fournisseur", "Montant", "Livraison prévue", "État"]} empty="Aucune livraison attendue.">{((open ?? []) as unknown as O[]).map(row)}</Table></div>
      </div>
    </>
  );
}
