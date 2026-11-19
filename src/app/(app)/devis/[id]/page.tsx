import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { QUOTE_STATUS, quoteTotals } from "@/lib/quotes";
import { addQuoteItem, convertQuote, removeQuoteItem, setQuoteStatus } from "../actions";

export const metadata = { title: "Devis" };
const OK: Record<string, string> = { cree: "Devis créé : ajoutez les actes prévus.", ligne: "Ligne ajoutée.", remis: "Devis remis au patient.", accepte: "Devis accepté.", refuse: "Devis refusé." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "caisse", "accueil", "direction", "medecin", "comptable"])) notFound();
  const supabase = await createClient();
  const [{ data: q }, { data: services }, { data: packages }] = await Promise.all([
    supabase.from("quotes").select("*, patient:patients(id, first_name, last_name, file_number), payer:payers(name), items:quote_items(id, kind, label, quantity, unit_price)").eq("id", id).maybeSingle(),
    supabase.from("services").select("id, name, price").eq("active", true).order("name"),
    supabase.from("packages").select("id, name, price").eq("active", true).order("name"),
  ]);
  if (!q) notFound();
  const p = q.patient as { id: string; first_name: string; last_name: string; file_number: string };
  const items = (q.items ?? []) as { id: string; kind: string; label: string; quantity: number; unit_price: number }[];
  const t = quoteTotals(items, q.discount, q.coverage_rate);
  const open = ["brouillon", "remis", "accepte"].includes(q.status);
  const editable = ["brouillon", "remis"].includes(q.status) && can(staff, ["admin", "caisse", "accueil", "medecin"]);
  return (
    <>
      <PageHeader title={`Devis n° ${q.number}`} subtitle={`${fullName(p)} · ${p.file_number} · ${q.title}`}
        actions={<>
          <LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton>
          <LinkButton variant="secondary" href={`/devis/${id}/imprimer`}>Imprimer</LinkButton>
          {q.invoice_id && <LinkButton href={`/factures/${q.invoice_id}`}>Voir la facture</LinkButton>}
        </>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2" data-devis-statut={q.status}><Badge tone={QUOTE_STATUS[q.status].tone}>{QUOTE_STATUS[q.status].label}</Badge><Badge>Valable jusqu&apos;au {dateFr(q.valid_until)}</Badge></div>
      <Card className="mb-4">
        <Table head={["Acte", "Quantité", "Prix unitaire", "Montant", ""]} empty="Aucune ligne.">
          {items.map((i) => <tr key={i.id} data-ligne-devis={i.label}><Td>{i.label}</Td><Td>{i.quantity}</Td><Td className="tabular-nums">{fcfa(i.unit_price)}</Td><Td className="tabular-nums">{fcfa(i.quantity * i.unit_price)}</Td>
            <Td>{editable && <form action={removeQuoteItem.bind(null, id, i.id)}><Submit variant="ghost" className="px-2 py-0.5 text-xs">Retirer</Submit></form>}</Td></tr>)}
        </Table>
        <div className="ml-auto mt-4 w-72 space-y-1 text-sm" data-totaux>
          <div className="flex justify-between"><span>Sous-total</span><span className="tabular-nums">{fcfa(t.sub)}</span></div>
          {q.discount > 0 && <div className="flex justify-between"><span>Remise</span><span className="tabular-nums">− {fcfa(q.discount)}</span></div>}
          <div className="flex justify-between font-bold"><span>Total estimé</span><span className="tabular-nums" data-total={t.total}>{fcfa(t.total)}</span></div>
          {t.payer > 0 && <div className="flex justify-between text-muted"><span>{(q.payer as { name: string } | null)?.name ?? "Organisme"} ({q.coverage_rate} %)</span><span className="tabular-nums">− {fcfa(t.payer)}</span></div>}
          <div className="flex justify-between font-bold"><span>Reste à charge estimé</span><span className="tabular-nums" data-reste={t.patient}>{fcfa(t.patient)}</span></div>
        </div>
      </Card>
      {editable && (
        <Card title="Ajouter un acte" className="mb-4">
          <form action={addQuoteItem.bind(null, id)} className="grid gap-2 sm:grid-cols-6">
            <Field label="Catalogue" className="sm:col-span-2"><Select name="pick" defaultValue=""><option value="">— Libellé libre —</option>
              <optgroup label="Actes">{(services ?? []).map((s) => <option key={s.id} value={`service:${s.id}`}>{s.name} · {fcfa(s.price)}</option>)}</optgroup>
              <optgroup label="Forfaits">{(packages ?? []).map((s) => <option key={s.id} value={`forfait:${s.id}`}>{s.name} · {fcfa(s.price)}</option>)}</optgroup></Select></Field>
            <Field label="ou libellé"><Input name="label" placeholder="Journée d'hospitalisation" /></Field>
            <Field label="Quantité"><Input type="number" name="quantity" min={1} defaultValue={1} /></Field>
            <Field label="Prix unitaire" hint="Vide = prix du catalogue"><Input type="number" name="unit_price" min={0} /></Field>
            <div className="flex items-end"><Submit variant="secondary">Ajouter</Submit></div>
          </form>
        </Card>
      )}
      {open && (
        <div className="flex flex-wrap items-end gap-3">
          {q.status === "brouillon" && <form action={setQuoteStatus.bind(null, id, "remis")} className="flex items-end gap-2"><Field label="Remise accordée (F CFA)"><Input type="number" name="discount" min={0} defaultValue={q.discount} /></Field><Submit>Remettre au patient</Submit></form>}
          {q.status === "remis" && <><form action={setQuoteStatus.bind(null, id, "accepte")}><Submit>Le patient accepte</Submit></form><form action={setQuoteStatus.bind(null, id, "refuse")}><Submit variant="ghost">Le patient refuse</Submit></form></>}
          {["remis", "accepte"].includes(q.status) && can(staff, ["admin", "caisse"]) && <form action={convertQuote.bind(null, id)}><Submit variant="secondary">Transformer en facture</Submit></form>}
        </div>
      )}
      {q.notes && <p className="mt-4 text-sm text-muted">{q.notes}</p>}
    </>
  );
}
