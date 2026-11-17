import Link from "next/link";
import { Badge, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { HR, HR_VIEW } from "@/lib/types";
import { CONTRACT, EMP_STATUS } from "@/lib/hr";
import { HrNav } from "../nav";

export const metadata = { title: "Personnel" };
type E = { id: string; matricule: string; first_name: string; last_name: string; job_title: string; contract_type: string; hire_date: string; base_salary: number; status: string; department: { id: string; code: string | null; name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(HR_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("employees").select("id, matricule, first_name, last_name, job_title, contract_type, hire_date, base_salary, status, department:departments(id, code, name)").order("last_name").limit(2000);
  if (!sp.tous) q = q.neq("status", "sorti");
  if (sp.service) q = q.eq("department_id", sp.service);
  if (sp.contrat) q = q.eq("contract_type", sp.contrat);
  const [{ data }, { data: deps }] = await Promise.all([q, supabase.from("departments").select("id, code, name").order("sort").order("name")]);
  let rows = (data ?? []) as unknown as E[];
  const term = (sp.q ?? "").toLowerCase().trim();
  if (term) rows = rows.filter((e) => `${e.first_name} ${e.last_name} ${e.matricule} ${e.job_title}`.toLowerCase().includes(term));
  return (
    <>
      <PageHeader title="Personnel" subtitle={`${rows.length} agent(s)`} actions={can(staff, HR) ? <LinkButton href="/rh/personnel/nouveau">Nouvel agent</LinkButton> : undefined} />
      <HrNav current="/rh/personnel" />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <input name="q" defaultValue={sp.q} placeholder="Nom, matricule, fonction…" className="rounded-lg border border-line px-3 py-2 text-sm" />
        <select name="service" defaultValue={sp.service ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Tous les services</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</select>
        <select name="contrat" defaultValue={sp.contrat ?? ""} className="rounded-lg border border-line px-3 py-2 text-sm"><option value="">Tous les contrats</option>{Object.entries(CONTRACT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="tous" value="1" defaultChecked={!!sp.tous} /> Inclure les sortis</label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Filtrer</button>
      </form>
      <Table head={["Matricule", "Agent", "Fonction", "Service", "Contrat", "Embauche", "Salaire de base", "Statut"]} empty="Aucun agent.">
        {rows.map((e) => (
          <tr key={e.id} data-emp={e.matricule}>
            <Td className="font-mono text-sm">{e.matricule}</Td>
            <Td><Link className="font-semibold text-primary" href={`/rh/personnel/${e.id}`}>{e.last_name.toUpperCase()} {e.first_name}</Link></Td>
            <Td className="text-sm">{e.job_title}</Td><Td className="text-sm">{e.department?.code ?? e.department?.name ?? "—"}</Td>
            <Td className="text-sm">{CONTRACT[e.contract_type]?.split(" (")[0]}</Td><Td>{dateFr(e.hire_date)}</Td>
            <Td className="tabular-nums">{e.base_salary ? fcfa(e.base_salary) : "—"}</Td>
            <Td><Badge tone={EMP_STATUS[e.status]?.tone}>{EMP_STATUS[e.status]?.label}</Badge></Td>
          </tr>))}
      </Table>
    </>
  );
}
