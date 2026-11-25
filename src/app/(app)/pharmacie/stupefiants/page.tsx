import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { countNarcotic } from "../clinical-actions";

export const metadata = { title: "Registre des stupéfiants" };
export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { entree: "Entrée", dispensation: "Délivrance", ajustement: "Ajustement", perime: "Destruction (périmé)", retour: "Retour", vente: "Vente", preparation: "Préparation" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: drugs } = await supabase.from("drugs").select("id, dci, form, strength").eq("narcotic", true).order("dci");
  const ids = (drugs ?? []).map((d) => d.id);
  const [{ data: lots }, { data: moves }, { data: counts }, { data: staffList }] = await Promise.all([
    supabase.from("stock_lots").select("drug_id, quantity").in("drug_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    supabase.from("stock_moves").select("id, drug_id, kind, quantity, reason, at, user_id").in("drug_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]).order("at", { ascending: false }).limit(200),
    supabase.from("narcotic_counts").select("id, drug_id, expected, counted, discrepancy, note, counted_at, by:profiles!narcotic_counts_counted_by_fkey(full_name), witness:profiles!narcotic_counts_witness_id_fkey(full_name)").order("counted_at", { ascending: false }).limit(50),
    supabase.from("profiles").select("id, full_name, role, active").order("full_name"),
  ]);
  const balance = (id: string) => (lots ?? []).filter((l) => l.drug_id === id).reduce((a, l) => a + l.quantity, 0);
  const name = (id: string) => (drugs ?? []).find((d) => d.id === id)?.dci ?? "";
  const pharma = can(staff, ["admin", "pharmacie"]);
  return (
    <>
      <PageHeader title="Registre des stupéfiants" subtitle="Entrées, sorties et solde en continu ; inventaire contradictoire à deux signatures" actions={<LinkButton variant="secondary" href="/pharmacie">Pharmacie</LinkButton>} />
      {sp.ok && <Notice tone={sp.ok === "ecart" ? "warn" : "ok"}>{sp.ok === "ecart" ? "Inventaire enregistré avec un écart : la direction est alertée." : "Inventaire conforme enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {(drugs ?? []).map((d) => <Card key={d.id} title={d.dci}><p className="text-sm" data-narcotic={d.dci}>Solde théorique : <b>{balance(d.id)}</b> <span className="text-muted">{d.form} {d.strength}</span></p></Card>)}
      </div>
      {pharma && (drugs ?? []).length > 0 && (
        <Card title="Inventaire contradictoire" className="mb-6">
          <form action={countNarcotic} className="flex flex-wrap items-end gap-3" data-count-form>
            <Field label="Stupéfiant"><Select name="drug_id">{(drugs ?? []).map((d) => <option key={d.id} value={d.id}>{d.dci}</option>)}</Select></Field>
            <Field label="Quantité comptée"><Input name="counted" type="number" min={0} className="w-28" /></Field>
            <Field label="Témoin"><Select name="witness_id" defaultValue=""><option value="">—</option>{(staffList ?? []).filter((u) => u.id !== staff.id && u.active && ["pharmacie", "admin", "infirmier", "medecin"].includes(u.role)).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</Select></Field>
            <Field label="Explication en cas d'écart"><Input name="note" className="w-72" /></Field>
            <Submit>Enregistrer l&apos;inventaire</Submit>
          </form>
        </Card>
      )}
      <Card title="Inventaires" className="mb-6">
        <Table head={["Date", "Stupéfiant", "Attendu", "Compté", "Écart", "Signataires"]} empty="Aucun inventaire.">
          {(counts ?? []).map((c) => (
            <tr key={c.id} data-count={c.discrepancy === 0 ? "conforme" : "ecart"}>
              <Td>{dateTimeFr(c.counted_at)}</Td><Td>{name(c.drug_id)}</Td><Td>{c.expected}</Td><Td>{c.counted}</Td>
              <Td>{c.discrepancy === 0 ? <Badge tone="ok">0</Badge> : <><Badge tone="danger">{c.discrepancy > 0 ? `+${c.discrepancy}` : c.discrepancy}</Badge><div className="text-xs">{c.note}</div></>}</Td>
              <Td className="text-xs">{(c.by as unknown as { full_name: string } | null)?.full_name} · témoin {(c.witness as unknown as { full_name: string } | null)?.full_name}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Mouvements">
        <Table head={["Date", "Stupéfiant", "Mouvement", "Quantité", "Motif", "Par"]} empty="Aucun mouvement.">
          {(moves ?? []).map((m) => (
            <tr key={m.id}><Td>{dateTimeFr(m.at)}</Td><Td>{name(m.drug_id)}</Td><Td>{KIND[m.kind] ?? m.kind}</Td><Td className="tabular-nums">{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</Td><Td>{m.reason}</Td><Td>{(staffList ?? []).find((u) => u.id === m.user_id)?.full_name ?? "—"}</Td></tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
