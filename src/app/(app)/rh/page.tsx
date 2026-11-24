import Link from "next/link";
import { Badge, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { HR_VIEW } from "@/lib/types";
import { CONTRACT, LEAVE_KIND, RUN_STATUS, monthFr } from "@/lib/hr";
import { HrNav } from "./nav";

export const metadata = { title: "Ressources humaines" };
type E = { id: string; first_name: string; last_name: string; job_title: string; contract_type: string; contract_end: string | null; status: string; department: { code: string | null; name: string } | null };

export default async function Page() {
  await requireRole(HR_VIEW);
  const supabase = await createClient();
  const t = todayISO();
  const in60 = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: emps }, { data: pending }, { data: away }, { data: runs }] = await Promise.all([
    supabase.from("employees").select("id, first_name, last_name, job_title, contract_type, contract_end, status, department:departments(code, name)").neq("status", "sorti"),
    supabase.from("leaves").select("id", { count: "exact" }).eq("status", "demande"),
    supabase.from("leaves").select("id, kind, end_date, employee:employees(first_name, last_name, job_title)").eq("status", "approuve").lte("start_date", t).gte("end_date", t),
    supabase.from("pay_runs").select("id, month, status, gross, net, employer_cost").order("month", { ascending: false }).limit(1),
  ]);
  const list = (emps ?? []) as unknown as E[];
  const active = list.filter((e) => e.status === "actif");
  const byContract = Object.entries(active.reduce<Record<string, number>>((a, e) => ({ ...a, [e.contract_type]: (a[e.contract_type] ?? 0) + 1 }), {}));
  const ending = list.filter((e) => e.contract_end && e.contract_end >= t && e.contract_end <= in60).sort((a, b) => a.contract_end!.localeCompare(b.contract_end!));
  const run = runs?.[0];
  return (
    <>
      <PageHeader title="Ressources humaines" subtitle="Personnel, contrats, congés et paie" actions={<><LinkButton variant="secondary" prefetch={false} href="/rh/edrh">Export e-DRH santé (CSV)</LinkButton><LinkButton href="/rh/personnel/nouveau">Nouvel agent</LinkButton></>} />
      <HrNav current="/rh" />
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-kpis>
        <Stat label="Effectif actif" value={active.length} hint={byContract.map(([k, n]) => `${n} ${CONTRACT[k]?.split(" ")[0]}`).join(" · ")} />
        <Stat label="Absents aujourd'hui" value={(away ?? []).length} />
        <Stat label="Congés à traiter" value={(pending ?? []).length} />
        <Stat label={run ? `Masse salariale — ${monthFr(run.month)}` : "Masse salariale"} value={run ? fcfa(run.employer_cost) : "—"} hint={run ? `brut ${fcfa(run.gross)} · net ${fcfa(run.net)} · ${RUN_STATUS[run.status].label}` : "aucune paie"} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-lg font-bold">Contrats arrivant à échéance (60 jours)</h2>
          <Table head={["Agent", "Fonction", "Contrat", "Fin"]} empty="Aucun contrat n'arrive à échéance.">
            {ending.map((e) => (
              <tr key={e.id}><Td><Link className="font-semibold text-primary" href={`/rh/personnel/${e.id}`}>{e.first_name} {e.last_name}</Link></Td><Td>{e.job_title}</Td>
                <Td>{CONTRACT[e.contract_type]}</Td><Td className="font-semibold text-warn">{dateFr(e.contract_end)}</Td></tr>))}
          </Table>
        </div>
        <div>
          <h2 className="mb-3 text-lg font-bold">Absents aujourd&apos;hui</h2>
          <Table head={["Agent", "Motif", "Retour prévu"]} empty="Personne n'est absent.">
            {((away ?? []) as unknown as { id: string; kind: string; end_date: string; employee: { first_name: string; last_name: string; job_title: string } }[]).map((l) => (
              <tr key={l.id}><Td>{l.employee.first_name} {l.employee.last_name}<div className="text-xs text-muted">{l.employee.job_title}</div></Td>
                <Td><Badge tone="info">{LEAVE_KIND[l.kind]}</Badge></Td><Td>{dateFr(new Date(new Date(l.end_date + "T12:00:00Z").getTime() + 86_400_000).toISOString().slice(0, 10))}</Td></tr>))}
          </Table>
        </div>
      </div>
    </>
  );
}
