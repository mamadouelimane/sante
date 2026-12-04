import Link from "next/link";
import { Badge, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { RATING } from "@/lib/hr-more";
import { HrNav } from "../nav";
import { startAppraisal } from "../hr-more-actions";

export const metadata = { title: "Évaluations annuelles" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "rh", "direction"]);
  const sp = await searchParams;
  const year = Number(sp.annee) || new Date().getFullYear();
  const supabase = await createClient();
  const [{ data: emps }, { data: aps }] = await Promise.all([
    supabase.from("employees").select("id, first_name, last_name, matricule, job_title, department:departments(name)").eq("status", "actif").order("last_name"),
    supabase.from("appraisals").select("id, employee_id, rating, evaluator_signed_at, employee_signed_at").eq("year", year),
  ]);
  const A = new Map((aps ?? []).map((a) => [a.employee_id, a]));
  const es = (emps ?? []) as unknown as { id: string; first_name: string; last_name: string; matricule: string; job_title: string; department: { name: string } | null }[];
  const state = (id: string) => { const a = A.get(id); return !a ? "a_faire" : a.employee_signed_at ? "terminee" : a.evaluator_signed_at ? "a_signer" : "en_cours"; };
  const L: Record<string, [string, "neutral" | "info" | "warn" | "ok"]> = { a_faire: ["À faire", "neutral"], en_cours: ["En cours", "info"], a_signer: ["À signer par l'agent", "warn"], terminee: ["Terminée", "ok"] };
  return (
    <>
      <PageHeader title={`Évaluations annuelles ${year}`} subtitle="Bilan des objectifs, appréciation, objectifs de l'année suivante, besoins de formation ; signature de l'évaluateur puis de l'agent" />
      <HrNav current="/rh/evaluations" />
      <form className="mb-4"><label className="text-sm font-medium">Année <input name="annee" type="number" defaultValue={year} className="ml-2 w-24 rounded-lg border border-line px-3 py-2" /></label></form>
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-evaluations-stats>{Object.entries(L).map(([k, [v]]) => <Stat key={k} label={v} value={String(es.filter((e) => state(e.id) === k).length)} />)}</div>
      <Table head={["Agent", "Service", "État", "Appréciation", ""]}>
        {es.map((e) => { const a = A.get(e.id), s = state(e.id); return (
          <tr key={e.id} data-evaluation={e.matricule}><Td>{e.last_name.toUpperCase()} {e.first_name}<div className="text-xs text-muted">{e.job_title}</div></Td><Td className="text-sm">{e.department?.name ?? "—"}</Td>
            <Td><Badge tone={L[s][1]}>{L[s][0]}</Badge></Td><Td>{a?.rating ? RATING[a.rating] : ""}</Td>
            <Td>{a ? <Link className="text-primary underline" href={`/rh/evaluations/${a.id}`}>Ouvrir</Link> : <form action={startAppraisal.bind(null, e.id, year)}><button className="text-sm text-primary underline">Commencer</button></form>}</Td></tr>); })}
      </Table>
    </>
  );
}
