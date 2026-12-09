import Link from "next/link";
import { Badge, Input, LinkButton, Notice, PageHeader, Select, Table, Td, cx } from "@/components/ui";
import { dateTimeFr } from "@/lib/format";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

import { Submit } from "@/components/submit";
import { assignCriticalFollowup, finishCriticalFollowup } from "../actions";

export const metadata = { title: "Suivi des alertes critiques" };

const VIEWS = [
  { key: "relancer", label: "À transmettre" },
  { key: "attente", label: "Accusé en attente" },
  { key: "acquittees", label: "Suite à documenter" },
  { key: "traitees", label: "Suite documentée" },
] as const;
const PAGE_SIZE = 50;

export default async function Page({ searchParams }: {
  searchParams: Promise<{ vue?: string; page?: string; erreur?: string }>;
}) {
  const [staff, filters, db] = await Promise.all([
    requireRole(["admin", "labo", "medecin"]), searchParams, createClient(),
  ]);
  const lab = can(staff, ["admin", "labo"]);
  const views = VIEWS.filter((view) => lab || view.key !== "relancer");
  const view = views.find(({ key }) => key === filters.vue) ?? views[0];
  const requestedPage = Number(filters.page ?? 1);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 10000 ? requestedPage : 1;
  const now = new Date().toISOString();
  const { data: doctors, error: doctorsError } = view.key === "acquittees" && can(staff, ["admin", "medecin"])
    ? await db.from("profiles").select("id, full_name").eq("clinic_id", staff.clinic_id).eq("active", true)
        .or("role.eq.medecin,extra_roles.cs.{medecin}").order("full_name")
    : { data: [], error: null };
  const start = (page - 1) * PAGE_SIZE;

  let query = db.from("lab_critical_calls")
    .select("id, order_id, detected_at, status, acknowledged_at, followup_delegate, followup_due_at, order:lab_orders!inner(status, doctor_id), followup:lab_critical_followups(resolution,resolved_at)", { count: "exact" })
    .neq("order.status", "annulee").is("retry_call_id", null);
  if (view.key === "relancer") query = query.in("status", ["a_appeler", "injoignable"]);
  if (view.key === "attente") query = query.is("acknowledged_at", null);
  if (view.key === "acquittees") query = query.not("acknowledged_at", "is", null).is("followup", null);
  if (view.key === "traitees") query = query.not("followup", "is", null);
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
      {doctorsError && <Notice tone="danger">La liste des médecins suppléants est indisponible.</Notice>}
      {filters.erreur && <Notice tone="danger">{filters.erreur}</Notice>}
      {error ? <Notice tone="danger">Le suivi des alertes est momentanément indisponible.</Notice> : (
        <>
          <Table head={["Alerte détectée", "Transmission", "Prise de connaissance", "Responsable et échéance", "Suite donnée", "Demande"]} empty="Aucune alerte dans cette vue.">
            {(data ?? []).map((alert) => {
              const followup = alert.followup as unknown as { resolution: string; resolved_at: string } | null;
              const order = alert.order as unknown as { doctor_id: string | null };
              const canAssign = can(staff, ["admin"]) || (can(staff, ["medecin"]) && order.doctor_id === staff.id);
              const canResolve = canAssign || alert.followup_delegate === staff.id;
              return (
              <tr key={alert.id}>
                <Td>{dateTimeFr(alert.detected_at)}</Td>
                <Td>
                  <Badge tone={alert.status === "appele" ? "ok" : "warn"}>
                    {alert.status === "appele" ? "Transmise" : alert.status === "injoignable" ? "Destinataire injoignable" : "À appeler"}
                  </Badge>
                </Td>
                <Td>{alert.acknowledged_at ? dateTimeFr(alert.acknowledged_at) : "En attente"}</Td>
                <Td>
                  <div>{alert.followup_delegate ? doctors?.find((doctor) => doctor.id === alert.followup_delegate)?.full_name ?? "Médecin suppléant" : "Prescripteur"}</div>
                  {alert.followup_due_at && <div>{dateTimeFr(alert.followup_due_at)} {!followup && alert.followup_due_at < now && <Badge tone="danger">En retard</Badge>}</div>}
                  {!followup && alert.acknowledged_at && canAssign && view.key === "acquittees" && !doctorsError &&
                    <details><summary className="text-primary">Modifier le suivi</summary>
                      <form action={assignCriticalFollowup.bind(null, alert.id)} className="grid gap-2">
                        <Select name="delegate" aria-label="Médecin suppléant" defaultValue={alert.followup_delegate ?? ""}>
                          <option value="">Prescripteur uniquement</option>
                          {(doctors ?? []).map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.full_name}</option>)}
                        </Select>
                        <Input name="due" type="datetime-local" aria-label="Échéance UTC" defaultValue={alert.followup_due_at?.slice(0, 16)} required />
                        <span className="text-xs text-muted">Échéance en UTC</span>
                        <Submit variant="secondary">Enregistrer</Submit>
                      </form>
                    </details>}
                </Td>
                <Td>{followup ? dateTimeFr(followup.resolved_at) : alert.acknowledged_at && canResolve ?
                  <form action={finishCriticalFollowup.bind(null, alert.id)} className="flex flex-wrap gap-2">
                    <Input name="resolution" aria-label="Suite donnée" placeholder="Suite donnée" required minLength={3} maxLength={1000} />
                    <Submit variant="secondary">Clôturer le suivi</Submit>
                  </form> : "En attente"}</Td>
                <Td><Link className="font-semibold text-primary" href={`/labo/${alert.order_id}`}>Ouvrir</Link></Td>
              </tr>
            ); })}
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
