import Link from "next/link";
import { LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { dateTimeFr, fcfa } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PurchasingNav } from "../nav";

export const metadata = { title: "Écarts fournisseurs" };
const PAGE_SIZE = 50;

export default async function Page({ searchParams }: {
  searchParams: Promise<{ vue?: string; page?: string }>;
}) {
  const [staff, filters, db] = await Promise.all([
    requireRole(["admin", "achats", "comptable", "direction"]), searchParams, createClient(),
  ]);
  const archived = filters.vue === "resolus";
  const requestedPage = Number(filters.page ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 10000 ? requestedPage : 1;
  const start = (page - 1) * PAGE_SIZE;
  const query = db.from("purchase_matching_issues")
    .select("id, order_id, supplier_reference, claimed_amount, reason, opened_at, resolved_at, resolution, order:purchase_orders(number)", { count: "exact" })
    .eq("clinic_id", staff.clinic_id);
  const { data, count, error } = await (archived ? query.not("resolved_at", "is", null) : query.is("resolved_at", null))
    .order(archived ? "resolved_at" : "opened_at", { ascending: archived })
    .order("id").range(start, start + PAGE_SIZE - 1);
  const href = (next: number) => `?vue=${archived ? "resolus" : "ouverts"}&page=${next}`;

  return (
    <>
      <PageHeader title="Écarts fournisseurs" subtitle="Centralisez les rapprochements suspendus et les résolutions." />
      <PurchasingNav current="/achats/ecarts" full showIssues />
      <nav className="mb-4 flex gap-2" aria-label="Statut des écarts">
        <LinkButton href="?vue=ouverts" variant={archived ? "secondary" : "primary"}>À traiter</LinkButton>
        <LinkButton href="?vue=resolus" variant={archived ? "primary" : "secondary"}>Résolus</LinkButton>
      </nav>
      {error ? <Notice tone="danger">Impossible de charger les écarts fournisseurs.</Notice> : (
        <>
          <Table head={["Commande", "Référence fournisseur", "Montant", "Signalé le", archived ? "Résolution" : "Motif"]} empty="Aucun écart dans cette vue.">
            {(data ?? []).map((issue) => {
              const order = issue.order as unknown as { number: string } | null;
              return (
                <tr key={issue.id}>
                  <Td><Link className="font-semibold text-primary" href={`/achats/commandes/${issue.order_id}#facture`}>{order?.number ?? "Ouvrir la commande"}</Link></Td>
                  <Td>{issue.supplier_reference}</Td>
                  <Td>{fcfa(issue.claimed_amount)}</Td>
                  <Td>{dateTimeFr(issue.opened_at)}</Td>
                  <Td>{archived ? <>{issue.resolution}<div className="text-xs text-muted">{dateTimeFr(issue.resolved_at)}</div></> : issue.reason}</Td>
                </tr>
              );
            })}
          </Table>
          {(page > 1 || (count ?? 0) > page * PAGE_SIZE) && (
            <nav className="mt-4 flex gap-2" aria-label="Pagination des écarts">
              {page > 1 && <LinkButton href={href(page - 1)} variant="secondary">Précédente</LinkButton>}
              {page < 10000 && (count ?? 0) > page * PAGE_SIZE && <LinkButton href={href(page + 1)} variant="secondary">Suivante</LinkButton>}
            </nav>
          )}
        </>
      )}
    </>
  );
}
