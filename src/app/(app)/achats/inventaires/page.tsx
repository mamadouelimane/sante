import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { PURCHASING_VIEW } from "@/lib/types";
import { PurchasingNav } from "../nav";
import { openInventory } from "./actions";

export const metadata = { title: "Inventaires" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: rows }, { data: lines }] = await Promise.all([
    supabase.from("inventory_counts").select("id, number, kind, scope, status, opened_at, validated_at, opener:profiles!inventory_counts_opened_by_fkey(full_name)").order("opened_at", { ascending: false }).limit(50),
    supabase.from("inventory_lines").select("count_id, expected, counted, presence"),
  ]);
  const stat = (id: string) => {
    const l = (lines ?? []).filter((x) => x.count_id === id);
    const done = l.filter((x) => x.counted !== null || x.presence !== null).length;
    const gaps = l.filter((x) => (x.counted !== null && Number(x.counted) !== Number(x.expected)) || x.presence === "absent" || x.presence === "deplace").length;
    return { total: l.length, done, gaps };
  };
  const kinds: [string, string][] = [];
  if (can(staff, ["admin", "pharmacie", "direction"])) kinds.push(["stock", "Stock de la pharmacie (lots de médicaments)"]);
  if (can(staff, ["admin", "technique", "achats", "direction"])) kinds.push(["materiel", "Matériel et équipements"]);
  return (
    <>
      <PageHeader title="Inventaires physiques" subtitle="Comptage, écarts, validation par une seconde personne et régularisation" />
      <PurchasingNav current="/achats/inventaires" full />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["N°", "Objet", "Ouvert", "Avancement", "Écarts", "État"]} empty="Aucun inventaire.">
            {(rows ?? []).map((r) => { const s = stat(r.id); return (
              <tr key={r.id} data-inventory={r.number}>
                <Td><Link className="font-semibold text-primary" href={`/achats/inventaires/${r.id}`}>{r.number}</Link></Td>
                <Td>{r.kind === "stock" ? "Stock pharmacie" : "Matériel"}{r.scope && <div className="text-xs text-muted">{r.scope}</div>}</Td>
                <Td className="text-sm">{dateTimeFr(r.opened_at)}<div className="text-xs text-muted">{(r.opener as unknown as { full_name: string } | null)?.full_name}</div></Td>
                <Td>{s.done}/{s.total}</Td>
                <Td>{s.gaps}</Td>
                <Td>{r.status === "en_cours" ? <Badge tone="info">En cours</Badge> : r.status === "valide" ? <Badge tone="ok">Validé</Badge> : <Badge>Annulé</Badge>}</Td>
              </tr>); })}
          </Table>
        </div>
        {kinds.length > 0 && (
          <Card title="Ouvrir un inventaire">
            <p className="mb-3 text-sm text-muted">Les quantités théoriques sont figées à lâouverture. Comptez sans regarder le théorique, puis faites valider par une autre personne.</p>
            <form action={openInventory} className="grid gap-3">
              <Field label="Type"><Select name="kind">{kinds.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Périmètre / observation"><Input name="scope" placeholder="Inventaire de fin dâexercice" /></Field>
              <Button data-open-inventory>Ouvrir lâinventaire</Button>
            </form>
          </Card>)}
      </div>
    </>
  );
}
