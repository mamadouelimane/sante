import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { dateTimeFr, fcfa } from "@/lib/format";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../../nav";

import { Submit } from "@/components/submit";
import { archiveReconciliation } from "./actions";

export const metadata = { title: "Rapprochement des immobilisations" };

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string; arrete?: string; erreur?: string }> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const { vue, arrete, erreur } = await searchParams;
  const db = await createClient();
  const [result, history] = await Promise.all([
    arrete ? db.from("asset_reconciliation_snapshots").select("id, balance_date, balances, note, recorded_at")
      .eq("id", arrete).maybeSingle() : db.rpc("reconcile_fixed_assets"),
    db.from("asset_reconciliation_snapshots").select("id, balance_date, recorded_at").order("recorded_at", { ascending: false }).limit(30),
  ]);
  const snapshot = arrete && !result.error ? result.data : null;
  const data = arrete ? snapshot?.balances : result.data;
  const error = result.error || (arrete && !snapshot);
  const rows = (data ?? []) as { account: string; label: string | null; register_balance: number; ledger_balance: number; variance: number }[];
  const differences = rows.filter((row) => Number(row.variance) !== 0);
  return <>
    <PageHeader title="Rapprochement des immobilisations"
      actions={<Link href="/comptabilite/immobilisations" className="text-primary">Registre des actifs</Link>} />
    <AccountingNav current="/comptabilite/immobilisations/rapprochement" />
    <p className="mb-4 text-sm text-muted">
      {snapshot ? `Arrêté du ${snapshot.balance_date}, enregistré le ${dateTimeFr(snapshot.recorded_at)}.` : "Situation au jour courant en base."} Comparaison des immobilisations intégrées et des amortissements comptabilisés aux soldes validés du grand livre. Les soldes créditeurs apparaissent en négatif.
    </p>
    {erreur && <Notice tone="danger">{erreur}</Notice>}
    {snapshot && <div className="mb-3 space-y-2 text-sm">
      <p className="whitespace-pre-wrap">{snapshot.note}</p>
      <a className="text-primary underline" href={`/comptabilite/immobilisations/rapprochement/export?arrete=${snapshot.id}`}>
        Télécharger l’arrêté complet (CSV)
      </a>
    </div>}
    <Card title="Arrêtés enregistrés" className="mb-4">
      <Link className="text-primary underline" href="/comptabilite/immobilisations/rapprochement">Situation actuelle</Link>
      {history.error ? <Notice tone="danger">Historique indisponible.</Notice> :
        <ul className="my-2 space-y-1 text-sm">{(history.data ?? []).map((row) =>
          <li key={row.id}><Link className="text-primary underline" href={`?arrete=${row.id}`}>{dateTimeFr(row.recorded_at)}</Link></li>)}</ul>}
      {!arrete && !error && rows.length > 0 && can(staff, ["admin","comptable"]) && <form action={archiveReconciliation} className="flex flex-wrap items-end gap-3">
        <Field label="Note de contrôle"><Input name="note" required minLength={5} maxLength={1000} /></Field>
        <Submit>Archiver les soldes actuels</Submit>
      </form>}
    </Card>
    {error ? <Notice tone="danger">Rapprochement indisponible.</Notice> : <>
      <nav className="mb-4 flex gap-4 text-sm text-primary" aria-label="Vues du rapprochement">
        <Link href={arrete ? `?arrete=${arrete}` : "?"} aria-current={vue !== "ecarts" ? "page" : undefined}>Tous les comptes</Link>
        <Link href={`?${new URLSearchParams({ vue: "ecarts", ...(arrete ? { arrete } : {}) })}`} aria-current={vue === "ecarts" ? "page" : undefined}>Comptes avec écart ({differences.length})</Link>
      </nav>
      <Table head={["Compte", "Intitulé", "Registre", "Grand livre", "Écart"]} empty="Aucun compte dans cette vue.">
        {(vue === "ecarts" ? differences : rows).map((row) => <tr key={row.account}>
          <Td><Link className="text-primary underline" href={`/comptabilite/editions?edition=grand_livre&compte=${encodeURIComponent(row.account)}`}>{row.account}</Link></Td>
          <Td>{row.label ?? "—"}</Td>
          <Td>{fcfa(Number(row.register_balance))}</Td><Td>{fcfa(Number(row.ledger_balance))}</Td>
          <Td><Badge tone={Number(row.variance) === 0 ? "ok" : "warn"}>{fcfa(Number(row.variance))}</Badge></Td>
        </tr>)}
      </Table>
    </>}
  </>;
}
