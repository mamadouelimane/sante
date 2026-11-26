import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { VOUCHER_STATUS } from "@/lib/labels";
import { cancelVoucher, createVoucher } from "../actions";

export const metadata = { title: "Bons de prise en charge" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "caisse", "accueil", "comptable", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const statut = ["valide", "utilise", "annule"].includes(sp.statut) ? sp.statut : "valide";
  const [{ data: vouchers }, { data: payers }] = await Promise.all([
    supabase.from("care_vouchers").select("*, payer:payers(name), patient:patients(id, first_name, last_name, file_number), invoice:invoices!care_vouchers_invoice_id_fkey(id, number)")
      .eq("status", statut).order("created_at", { ascending: false }).limit(200),
    supabase.from("payers").select("id, name, voucher_required").eq("active", true).neq("kind", "etat").order("name"),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const write = can(staff, ["admin", "caisse", "accueil", "comptable"]);
  return (
    <>
      <PageHeader title="Bons de prise en charge" subtitle="Bons délivrés par les IPM et assurances avant les soins : numéro, validité, montant maximal. Rattachés à la facture, ils conditionnent son envoi au bordereau."
        actions={<Link className="text-sm font-semibold text-primary" href="/tiers-payant">← Tiers payant</Link>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "annule" ? "Bon annulé." : "Bon enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="mb-3 flex gap-3 text-sm">{Object.entries(VOUCHER_STATUS).map(([k, v]) => <Link key={k} href={`/tiers-payant/bons?statut=${k}`} className={k === statut ? "font-semibold" : "text-primary"}>{v.label}s</Link>)}</div>
          <Table head={["Bon", "Patient", "Organisme", "Validité", "Plafond", ""]} empty="Aucun bon.">
            {(vouchers ?? []).map((v) => {
              const pt = v.patient as { id: string; first_name: string; last_name: string; file_number: string };
              const inv = v.invoice as { id: string; number: number } | null;
              const expired = v.status === "valide" && v.valid_until < today;
              return (
                <tr key={v.id} data-bon={v.number}>
                  <Td className="font-mono">{v.number}</Td>
                  <Td><Link className="text-primary" href={`/patients/${pt.id}`}>{pt.last_name} {pt.first_name}</Link><div className="text-xs text-muted">{pt.file_number}</div></Td>
                  <Td>{(v.payer as { name: string }).name}</Td>
                  <Td>{dateFr(v.issued_on)} → {dateFr(v.valid_until)}{expired && <> <Badge tone="danger">Expiré</Badge></>}</Td>
                  <Td className="tabular-nums">{v.max_amount ? fcfa(v.max_amount) : "—"}</Td>
                  <Td>
                    <Badge tone={VOUCHER_STATUS[v.status].tone}>{VOUCHER_STATUS[v.status].label}</Badge>
                    {inv && <Link className="ml-2 text-sm text-primary" href={`/factures/${inv.id}`}>Facture n° {inv.number}</Link>}
                    {v.status === "valide" && can(staff, ["admin", "caisse", "comptable"]) && <form action={cancelVoucher.bind(null, v.id)} className="inline"><button className="ml-2 text-sm text-danger">Annuler</button></form>}
                  </Td>
                </tr>
              );
            })}
          </Table>
        </div>
        {write && (
          <Card title="Enregistrer un bon" className="h-fit">
            <form action={createVoucher} className="flex flex-col gap-3" data-form-bon>
              <Field label="N° de dossier du patient"><Input name="file_number" required defaultValue={sp.dossier ?? ""} /></Field>
              <Field label="Organisme" hint="Par défaut : l'organisme du patient"><Select name="payer_id" defaultValue=""><option value="">Organisme du patient</option>{(payers ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.voucher_required ? " (bon exigé)" : ""}</option>)}</Select></Field>
              <Field label="N° du bon"><Input name="number" required /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Délivré le"><Input name="issued_on" type="date" defaultValue={today} required /></Field>
                <Field label="Valable jusqu'au"><Input name="valid_until" type="date" defaultValue={in30} required /></Field>
              </div>
              <Field label="Montant maximal pris en charge (F CFA, facultatif)"><Input name="max_amount" type="number" min={0} /></Field>
              <Field label="Objet (facultatif)"><Input name="note" placeholder="Hospitalisation, bilan, chirurgie…" /></Field>
              <Submit>Enregistrer le bon</Submit>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
