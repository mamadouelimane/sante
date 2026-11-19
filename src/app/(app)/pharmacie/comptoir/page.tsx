import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, timeFr, todayISO } from "@/lib/format";
import { sellCounter } from "../externe-actions";

export const metadata = { title: "Vente au comptoir" };
const LINES = 6;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "pharmacie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const [{ data: drugs }, { data: lots }, { data: sales }] = await Promise.all([
    supabase.from("drugs").select("id, dci, form, strength, price, otc").eq("active", true).order("dci"),
    supabase.from("stock_lots").select("drug_id, quantity").gt("quantity", 0).gt("expiry", today),
    supabase.from("counter_sales").select("id, number, sold_at, total, method, status, customer_name").gte("sold_at", `${today}T00:00:00Z`).order("sold_at", { ascending: false }),
  ]);
  const stock = new Map<string, number>();
  for (const l of lots ?? []) stock.set(l.drug_id, (stock.get(l.drug_id) ?? 0) + l.quantity);
  const avail = (drugs ?? []).filter((d) => (stock.get(d.id) ?? 0) > 0);
  const paid = (sales ?? []).filter((s) => s.status === "payee");
  return (
    <>
      <PageHeader title="Vente au comptoir" subtitle="Clients externes : ordonnance d'un autre établissement ou produits en vente libre"
        actions={<Link className="text-sm text-primary underline" href="/pharmacie">Retour à la pharmacie</Link>} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Ventes du jour" value={paid.length} />
        <Stat label="Chiffre du jour" value={fcfa(paid.reduce((t, s) => t + s.total, 0))} />
        <Stat label="Dont espèces" value={fcfa(paid.filter((s) => s.method === "especes").reduce((t, s) => t + s.total, 0))} hint="comptées à la clôture de votre caisse" />
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <Card title="Nouvelle vente" className="lg:col-span-3">
          <form action={sellCounter} className="flex flex-col gap-3">
            {Array.from({ length: LINES }, (_, i) => (
              <div key={i} className="grid grid-cols-[1fr_6rem] gap-2" data-ligne={i}>
                <Select name="drug_id" aria-label={`Médicament ${i + 1}`} defaultValue="">
                  <option value="">{i === 0 ? "Choisir un médicament…" : "—"}</option>
                  {avail.map((d) => <option key={d.id} value={d.id}>{d.dci} {d.strength ?? ""} {d.form} — {fcfa(d.price)}{d.otc ? " · vente libre" : ""} (stock {stock.get(d.id)})</option>)}
                </Select>
                <Input name="qty" type="number" min={0} defaultValue={i === 0 ? 1 : 0} aria-label={`Quantité ${i + 1}`} />
              </div>
            ))}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Client (facultatif)"><Input name="customer" /></Field>
              <Field label="Téléphone (facultatif)"><Input name="phone" /></Field>
              <Field label="Prescripteur" hint="Obligatoire hors vente libre"><Input name="prescriber" placeholder="Dr …, établissement" /></Field>
              <Field label="Date de l'ordonnance"><Input name="rx_date" type="date" max={today} /></Field>
              <Field label="Paiement"><Select name="method" defaultValue="especes"><option value="especes">Espèces</option><option value="wave">Wave</option><option value="orange_money">Orange Money</option><option value="carte">Carte</option></Select></Field>
              <Field label="Référence (mobile, carte)"><Input name="reference" /></Field>
            </div>
            <div><Submit>Encaisser et délivrer</Submit></div>
            <p className="text-xs text-muted">Les lots sont sortis du stock en commençant par la péremption la plus proche. Les ventes en espèces entrent dans le montant attendu à la clôture de votre caisse.</p>
          </form>
        </Card>
        <Card title="Ventes du jour" className="lg:col-span-2">
          <Table head={["N°", "Heure", "Client", "Montant", ""]} empty="Aucune vente aujourd'hui.">
            {(sales ?? []).map((s) => (
              <tr key={s.id} data-vente={s.number}>
                <Td><Link className="text-primary underline" href={`/pharmacie/comptoir/${s.id}`}>{s.number}</Link></Td><Td>{timeFr(s.sold_at)}</Td>
                <Td className="text-sm">{s.customer_name ?? "—"}</Td><Td>{fcfa(s.total)}</Td>
                <Td>{s.status === "annulee" && <Badge tone="neutral">Annulée</Badge>}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
