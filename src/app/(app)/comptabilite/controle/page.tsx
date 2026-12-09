import Link from "next/link";
import { Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { period } from "@/lib/accounting";
import { fcfa } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav, PeriodForm } from "../nav";

export const metadata = { title: "Audit et contrôle de gestion" };

const entities: Record<string, string> = {
  journal_entries: "Écriture",
  expenses: "Dépense",
  expense_payments: "Règlement fournisseur",
  fiscal_years: "Exercice",
  fiscal_periods: "Période",
};
const operations: Record<string, string> = { insert: "Création", update: "Modification", delete: "Suppression" };
const formatDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "UTC" });

export default async function Page({ searchParams }: { searchParams: Promise<{ du?: string; au?: string }> }) {
  await requireRole(ACCOUNTING_VIEW);
  const { du, au } = period(await searchParams);
  const db = await createClient();
  const [activity, totals] = await Promise.all([
    db.rpc("accounting_audit_events", { p_from: du, p_to: au }),
    db.rpc("accounting_department_totals", { p_from: du, p_to: au }),
  ]);

  return (
    <>
      <PageHeader title="Audit et contrôle de gestion" subtitle="Charges, produits et opérations comptables de l’établissement" />
      <AccountingNav current="/comptabilite/controle" />
      <PeriodForm du={du} au={au} />
      <div className="grid gap-6">
        <Card title="Charges et produits comptabilisés par service">
          <p className="mb-3 text-sm text-muted">Classes 6 et 7, hors écritures de clôture. Les montants sans service sont regroupés sous « Sans imputation ».</p>
          {totals.error ? <Notice tone="danger">Les totaux par service sont indisponibles.</Notice> :
            <Table head={["Service", "Charges", "Produits", "Produits moins charges"]} empty="Aucun mouvement sur la période.">
              {totals.data.map((row: { department: string | null; department_name: string; charges: number; products: number }) => (
                <tr key={row.department ?? "unassigned"}>
                  <Td>{row.department_name}</Td><Td>{fcfa(Number(row.charges))}</Td><Td>{fcfa(Number(row.products))}</Td>
                  <Td>{fcfa(Number(row.products) - Number(row.charges))}</Td>
                </tr>
              ))}
            </Table>}
        </Card>
        <Card title="Journal des opérations comptables">
          <p className="mb-3 text-sm text-muted">Les 200 opérations les plus récentes de la période. Horaires en UTC.</p>
          {activity.error ? <Notice tone="danger">Le journal des opérations est indisponible.</Notice> :
            <Table head={["Date", "Opération", "Objet", "Référence", "Identifiant de l’agent"]} empty="Aucune opération enregistrée.">
              {activity.data.map((event: { id: number; occurred_at: string; operation: string; entity: string; reference: string | null; actor: string | null }) => (
                <tr key={event.id}>
                  <Td>{formatDate.format(new Date(event.occurred_at))}</Td><Td>{operations[event.operation] ?? event.operation}</Td>
                  <Td>{entities[event.entity] ?? event.entity}</Td>
                  <Td>{event.entity === "journal_entries" && event.reference && event.operation !== "delete"
                    ? <Link className="text-primary underline" href={`/comptabilite/ecritures/${event.reference}`}>{event.reference}</Link>
                    : event.reference ?? "—"}</Td>
                  <Td>{event.actor ?? "Système"}</Td>
                </tr>
              ))}
            </Table>}
        </Card>
      </div>
    </>
  );
}
