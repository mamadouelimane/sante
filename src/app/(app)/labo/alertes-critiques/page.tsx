import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Table, Td, cx } from "@/components/ui";
import { dateTimeFr } from "@/lib/format";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Suivi des alertes critiques" };

const VIEWS = [
  { key: "relancer", label: "À transmettre" },
  { key: "attente", label: "Accusé en attente" },
  { key: "acquittees", label: "Accusé enregistré" },
] as const;
const PAGE_SIZE = 50;

export default async function Page({ searchParams }: {
  searchParams: Promise<{ vue?: string; page?: string }>;
}) {
  const [staff, filters, db] = await Promise.all([
    requireRole(["admin", "labo", "medecin"]), searchParams, createClient(),
  ]);
  const lab = can(staff, ["admin", "labo"]);
  const views = VIEWS.filter((view) => lab || view.key !== "relancer");
  const view = views.find(({ key }) => key === filters.vue) ?? views[0];
  const requestedPage = Number(filters.page ?? 1);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 10000 ? requestedPage : 1;
  const start = (page - 1) * PAGE_SIZE;

  let query = db.from("lab_critical_calls")
    .select("id, order_id, detected_at, status, acknowledged_at, order:lab_orders!inner(status)", { count: "exact" })
    .neq("order.status", "annulee").is("retry_call_id", null);
  if (view.key === "relancer") query = query.in("status", ["a_appeler", "injoignable"]);
  if (view.key === "attente") query = query.is("acknowledged_at", null);
  if (view.key === "acquittees") query = query.not("acknowledged_at", "is", null);
  const { data, count, error } = await query
    .order("detected_at", { ascending: view.key !== "acquittees" }).order("id")
    .range(start, start + PAGE_SIZE - 1);

  return (
    <>
      <PageHeader title="Suivi des alertes critiques"
        subtitle={lab ? "Suivez la transmission téléphonique et la prise de connaissance du prescripteur." : "Alertes concernant vos demandes d’examens."}
        actions={<LinkButton href="/labo" variant="secondary">Laboratoire</LinkButton>} />
      <nav aria-label="Alertes par statut" className="mb-4 flex flex-wrap gap-2 border-b border-line">
        {views.map((option) => (
          <Link key={option.key} href={`?vue=${option.key}`} aria-current={view.key === option.key ? "page" : undefined}
            className={cx("border-b-2 px-3 py-2 text-sm font-semibold", view.key === option.key ? "border-primary text-primary" : "border-transparent text-muted")}>
            {option.label}
          </Link>
        ))}
      </nav>
      {error ? <Notice tone="danger">Le suivi des alertes est momentanément indisponible.</Notice> : (
        <>
          <Table head={["Alerte détectée", "Transmission", "Prise de connaissance", "Demande"]} empty="Aucune alerte dans cette vue.">
            {(data ?? []).map((alert) => (
              <tr key={alert.id}>
                <Td>{dateTimeFr(alert.detected_at)}</Td>
                <Td>
                  <Badge tone={alert.status === "appele" ? "ok" : "warn"}>
                    {alert.status === "appele" ? "Transmise" : alert.status === "injoignable" ? "Destinataire injoignable" : "À appeler"}
                  </Badge>
                </Td>
                <Td>{alert.acknowledged_at ? dateTimeFr(alert.acknowledged_at) : "En attente"}</Td>
                <Td><Link className="font-semibold text-primary" href={`/labo/${alert.order_id}`}>Ouvrir</Link></Td>
              </tr>
            ))}
          </Table>
          {(page > 1 || (count ?? 0) > page * PAGE_SIZE) && (
            <nav aria-label="Pages des alertes" className="mt-4 flex gap-2">
              {page > 1 && <LinkButton variant="secondary" href={`?vue=${view.key}&page=${page - 1}`}>Précédente</LinkButton>}
              {(count ?? 0) > page * PAGE_SIZE && <LinkButton variant="secondary" href={`?vue=${view.key}&page=${page + 1}`}>Suivante</LinkButton>}
            </nav>
          )}
        </>
      )}
    </>
  );
}
