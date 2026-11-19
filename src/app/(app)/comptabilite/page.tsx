import Link from "next/link";
import { Button, Card, Notice, PageHeader, Stat, Table, Td, LinkButton } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { JOURNALS, SOURCE, type BalanceRow } from "@/lib/accounting";
import { AccountingNav } from "./nav";
import { postPending } from "./actions";

export const metadata = { title: "Comptabilité" };
const TREASURY: [string, string][] = [["571", "Caisse"], ["521", "Banque"], ["5215", "Wave"], ["5216", "Orange Money"]];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO();
  const month = today.slice(0, 8) + "01";
  const [{ data: pending }, { data: m }, { data: all }, { data: recent }, { data: due }, { data: extra }] = await Promise.all([
    supabase.rpc("pending_postings"),
    supabase.rpc("account_balance", { p_from: month, p_to: today }),
    supabase.rpc("account_balance", { p_from: "2000-01-01", p_to: today }),
    supabase.from("journal_entries").select("id, number, journal, entry_date, label, source_type").eq("status", "validee").order("created_at", { ascending: false }).limit(12),
    supabase.from("expenses").select("id, number, label, amount, paid, due_date, supplier:suppliers(name)").in("status", ["a_payer", "partielle"]).order("due_date", { ascending: true, nullsFirst: false }).limit(8),
    supabase.rpc("pending_postings_extra"),
  ]);
  const P = { ...((pending ?? {}) as Record<string, number>), ...((extra ?? {}) as Record<string, number>) };
  const nPending = Object.values(P).reduce((s, v) => s + v, 0);
  const mm = (m ?? []) as BalanceRow[], aa = (all ?? []) as BalanceRow[];
  const prod = mm.filter((r) => r.account.startsWith("7")).reduce((s, r) => s - r.solde, 0);
  const chg = mm.filter((r) => r.account.startsWith("6")).reduce((s, r) => s + r.solde, 0);
  const bal = (prefix: string, exact = false) => aa.filter((r) => (exact ? r.account === prefix : r.account.startsWith(prefix))).reduce((s, r) => s + r.solde, 0);
  const tiersPatients = bal("4111", true), tiersOrg = bal("4112", true) + bal("4113", true), fournisseurs = -bal("401", true);
  const editor = can(staff, ACCOUNTING);

  return (
    <>
      <PageHeader title="Comptabilité" subtitle="Comptabilité générale et analytique — SYSCOHADA révisé"
        actions={editor ? <LinkButton href="/comptabilite/ecritures/nouvelle" variant="secondary">Saisir une écriture</LinkButton> : undefined} />
      <AccountingNav current="/comptabilite" />
      {sp.ok && <Notice tone="ok">{sp.ok}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="À comptabiliser" className="mb-6" actions={editor && nPending > 0 ? (
        <form action={postPending}><input type="hidden" name="until" value={today} /><Button data-post>Générer les écritures</Button></form>) : undefined}>
        {nPending === 0 ? <p className="text-sm text-muted" data-pending="0">Tout est comptabilisé.</p> : (
          <p className="text-sm" data-pending={nPending}>
            {P.factures} facture(s){P.annulations ? `, ${P.annulations} annulation(s)` : ""}, {P.encaissements} encaissement(s), {P.reglements} règlement(s) d’organismes, {P.depenses} dépense(s), {P.paiements_fournisseurs} paiement(s) fournisseurs{P.avances ? `, ${P.avances} avance(s) ou remboursement(s)` : ""}{P.ventes_comptoir ? `, ${P.ventes_comptoir} vente(s) au comptoir` : ""} attendent leur écriture.
          </p>)}
        <p className="mt-2 text-xs text-muted">Les écritures sont produites automatiquement à partir de la facturation, de la caisse, du tiers payant et des dépenses ; chaque pièce n’est comptabilisée qu’une fois.</p>
      </Card>
      <div className="mb-6 grid gap-4 sm:grid-cols-3" data-kpis>
        <Stat label="Produits du mois" value={fcfa(prod)} />
        <Stat label="Charges du mois" value={fcfa(chg)} />
        <Stat label="Résultat du mois" value={fcfa(prod - chg)} hint={prod - chg >= 0 ? "bénéfice" : "perte"} />
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-treasury>
        {TREASURY.map(([a, l]) => <Stat key={a} label={`${l} (${a})`} value={fcfa(bal(a, true))} />)}
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Créances patients (4111)" value={fcfa(tiersPatients)} />
        <Stat label="Créances organismes (4112, 4113)" value={fcfa(tiersOrg)} />
        <Stat label="Dettes fournisseurs (401)" value={fcfa(fournisseurs)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-lg font-bold">Dernières écritures</h2>
          <Table head={["N°", "Date", "Journal", "Libellé"]} empty="Aucune écriture.">
            {(recent ?? []).map((e) => (
              <tr key={e.id}>
                <Td><Link className="font-semibold text-primary" href={`/comptabilite/ecritures/${e.id}`}>{e.number}</Link></Td>
                <Td>{dateFr(e.entry_date)}</Td><Td title={JOURNALS[e.journal]}>{e.journal}</Td>
                <Td className="text-sm">{e.label}<div className="text-xs text-muted">{SOURCE[e.source_type]}</div></Td>
              </tr>))}
          </Table>
        </div>
        <div>
          <h2 className="mb-3 text-lg font-bold">Fournisseurs à payer</h2>
          <Table head={["N°", "Fournisseur", "Reste dû", "Échéance"]} empty="Aucune dépense en attente.">
            {((due ?? []) as unknown as { id: string; number: string; label: string; amount: number; paid: number; due_date: string | null; supplier: { name: string } | null }[]).map((x) => (
              <tr key={x.id}>
                <Td><Link className="font-semibold text-primary" href={`/comptabilite/depenses/${x.id}`}>{x.number}</Link></Td>
                <Td>{x.supplier?.name}<div className="text-xs text-muted">{x.label}</div></Td>
                <Td className="tabular-nums">{fcfa(x.amount - x.paid)}</Td>
                <Td className={x.due_date && x.due_date < today ? "font-semibold text-danger" : ""}>{x.due_date ? dateFr(x.due_date) : "—"}</Td>
              </tr>))}
          </Table>
        </div>
      </div>
    </>
  );
}
