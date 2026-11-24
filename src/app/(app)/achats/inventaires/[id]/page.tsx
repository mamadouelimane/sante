import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { PURCHASING_VIEW } from "@/lib/types";
import { PRESENCE } from "@/lib/procurement";
import { PurchasingNav } from "../../nav";
import { saveCounts, validateInventory } from "../actions";

export const metadata = { title: "Inventaire" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(PURCHASING_VIEW);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: c }, { data: lines }] = await Promise.all([
    supabase.from("inventory_counts").select("*, opener:profiles!inventory_counts_opened_by_fkey(full_name), validator:profiles!inventory_counts_validated_by_fkey(full_name)").eq("id", id).maybeSingle(),
    supabase.from("inventory_lines").select("id, label, expected, counted, presence, found_location, lot_id, stock_lots(unit_cost)").eq("count_id", id).order("label"),
  ]);
  if (!c) notFound();
  const open = c.status === "en_cours";
  const stock = c.kind === "stock";
  const all = lines ?? [];
  const left = all.filter((l) => l.counted === null && l.presence === null).length;
  const gapValue = all.reduce((s, l) => s + (l.counted !== null ? (Number(l.counted) - Number(l.expected)) * Number((l.stock_lots as unknown as { unit_cost: number } | null)?.unit_cost ?? 0) : 0), 0);
  const nGaps = all.filter((l) => (l.counted !== null && Number(l.counted) !== Number(l.expected)) || (l.presence && l.presence !== "present")).length;
  const sameUser = c.opened_by === staff.id;
  return (
    <>
      <PageHeader title={`Inventaire ${c.number}`} subtitle={`${stock ? "Stock de la pharmacie" : "Matériel et équipements"}${c.scope ? ` · ${c.scope}` : ""} · ouvert le ${dateTimeFr(c.opened_at)} par ${(c.opener as { full_name: string } | null)?.full_name ?? "—"}`} />
      <PurchasingNav current="/achats/inventaires" full />
      {sp.ok === "valide" && <div data-valide><Notice tone="ok">Inventaire validé{stock ? ` : ${sp.ajustements} lot(s) régularisé(s) dans le stock.` : ` : ${sp.absents} équipement(s) absent(s) à rechercher.`}</Notice></div>}
      {sp.ok && sp.ok !== "valide" && <Notice tone="ok">{sp.ok === "ouvert" ? "Inventaire ouvert : quantités théoriques figées." : "Comptage enregistré."}</Notice>}
      {sp.erreur && <div data-erreur><Notice tone="danger">{sp.erreur}</Notice></div>}
      <div className="mb-4 grid grid-cols-3 gap-3 text-sm">
        <Card><div className="text-muted">Lignes restant à compter</div><div className="text-2xl font-bold" data-left>{left}</div></Card>
        <Card><div className="text-muted">Écarts constatés</div><div className="text-2xl font-bold" data-gaps>{nGaps}</div></Card>
        {stock && <Card><div className="text-muted">Valeur de lâécart</div><div className="text-2xl font-bold tabular-nums" data-gap-value>{Math.round(gapValue).toLocaleString("fr-FR")} FCFA</div></Card>}
      </div>
      <form action={saveCounts.bind(null, id)}>
        <Table head={stock ? ["Lot", "Théorique", "Compté", "Écart"] : ["Équipement", "Constat", "Emplacement trouvé"]} empty="Rien à compter.">
          {all.map((l) => {
            const gap = l.counted !== null ? Number(l.counted) - Number(l.expected) : null;
            return (
              <tr key={l.id} data-line={l.label}>
                <Td className="text-sm font-semibold">{l.label}</Td>
                {stock ? (<>
                  <Td className="tabular-nums">{Number(l.expected)}</Td>
                  <Td>{open ? <Input name={`n_${l.id}`} inputMode="decimal" defaultValue={l.counted ?? ""} className="w-24" /> : Number(l.counted)}</Td>
                  <Td>{gap === null ? "—" : gap === 0 ? <Badge tone="ok">0</Badge> : <Badge tone="danger">{gap > 0 ? `+${gap}` : gap}</Badge>}</Td>
                </>) : (<>
                  <Td>{open ? <Select name={`p_${l.id}`} defaultValue={l.presence ?? ""}><option value="">—</option>{Object.entries(PRESENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
                    : <Badge tone={l.presence === "present" ? "ok" : "danger"}>{PRESENCE[l.presence ?? ""] ?? "—"}</Badge>}</Td>
                  <Td>{open ? <Input name={`l_${l.id}`} defaultValue={l.found_location ?? ""} placeholder="si déplacé" /> : l.found_location ?? "—"}</Td>
                </>)}
              </tr>);
          })}
        </Table>
        {open && <div className="mt-3"><Button data-save-counts>Enregistrer le comptage</Button></div>}
      </form>
      {open && (
        <Card title="Validation" className="mt-6">
          {sameUser ? <p className="text-sm text-muted">La validation doit être faite par une autre personne que celle qui a ouvert lâinventaire.</p> : left > 0 ? <p className="text-sm text-muted">{left} ligne(s) restent à compter.</p> : null}
          <form action={validateInventory.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="Observation"><Input name="note" /></Field>
            <Button data-validate className="self-end">{stock ? "Valider et régulariser le stock" : "Valider lâinventaire"}</Button>
          </form>
        </Card>)}
      {!open && c.validated_at && <p className="mt-4 text-sm text-muted">Validé le {dateTimeFr(c.validated_at)} par {(c.validator as { full_name: string } | null)?.full_name ?? "—"}{c.note ? ` — ${c.note}` : ""}.</p>}
    </>
  );
}
