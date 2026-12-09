import Link from "next/link";
import { Badge, Notice, PageHeader, Table, Td } from "@/components/ui";
import { fcfa } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../../nav";

export const metadata = { title: "Rapprochement des immobilisations" };

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  await requireRole(ACCOUNTING_VIEW);
  const { vue } = await searchParams;
  const db = await createClient();
  const { data, error } = await db.rpc("reconcile_fixed_assets");
  const rows = (data ?? []) as { account: string; label: string | null; register_balance: number; ledger_balance: number; variance: number }[];
  const differences = rows.filter((row) => Number(row.variance) !== 0);
  return <>
    <PageHeader title="Rapprochement des immobilisations"
      actions={<Link href="/comptabilite/immobilisations" className="text-primary">Registre des actifs</Link>} />
    <AccountingNav current="/comptabilite/immobilisations/rapprochement" />
    <p className="mb-4 text-sm text-muted">
      Situation au jour courant en base. Comparaison des immobilisations intégrées et des amortissements comptabilisés aux soldes validés du grand livre. Les soldes créditeurs apparaissent en négatif.
    </p>
    {error ? <Notice tone="danger">Rapprochement indisponible.</Notice> : <>
      <nav className="mb-4 flex gap-4 text-sm text-primary" aria-label="Vues du rapprochement">
        <Link href="?" aria-current={vue !== "ecarts" ? "page" : undefined}>Tous les comptes</Link>
        <Link href="?vue=ecarts" aria-current={vue === "ecarts" ? "page" : undefined}>Comptes avec écart ({differences.length})</Link>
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
