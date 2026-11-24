import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { dueDate, type Step } from "@/lib/pathways";
import { seedPathways } from "./actions";

export const metadata = { title: "Parcours de soins" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: pws }, { data: enr }] = await Promise.all([
    supabase.from("care_pathways").select("id, code, name, indication, icd_prefix, steps, source").eq("active", true).order("name"),
    supabase.from("pathway_enrollments").select("id, status, started_at, pathway_id, admission:admissions(id, patient:patients(first_name, last_name, file_number)), done:pathway_steps(step_index, outcome)").order("started_at", { ascending: false }).limit(100),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  type E = { id: string; status: string; started_at: string; pathway_id: string; admission: { id: string; patient: { first_name: string; last_name: string; file_number: string } } | null; done: { step_index: number; outcome: string }[] };
  const list = (enr ?? []) as unknown as E[];
  const stats = (pid: string) => {
    const es = list.filter((e) => e.pathway_id === pid);
    const steps = es.flatMap((e) => e.done); const ec = steps.filter((s) => s.outcome === "ecart").length;
    return { n: es.length, conform: steps.length ? Math.round((100 * (steps.length - ec)) / steps.length) : null };
  };
  return (
    <>
      <PageHeader title="Parcours de soins" subtitle="Protocoles de prise en charge par pathologie : étapes jour par jour, suivi des écarts" />
      {sp.ok && <Notice tone="ok">Parcours de référence chargés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(pws ?? []).length === 0 && can(staff, ["admin", "medecin"]) && (
        <Card className="mb-6"><p className="mb-3 text-sm">Aucun parcours. Chargez les parcours de référence (paludisme grave, césarienne, pneumonie, acidocétose), à adapter par la commission médicale.</p>
          <form action={seedPathways}><Submit data-seed-pathways>Charger les parcours de référence</Submit></form></Card>)}
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        {(pws ?? []).map((p) => { const st = stats(p.id); return (
          <Card key={p.id} title={p.name}>
            <p className="text-sm text-muted">{p.indication}{p.icd_prefix ? ` · CIM-10 ${p.icd_prefix}` : ""}</p>
            <p className="mt-1 text-sm">{(p.steps as Step[]).length} étapes sur {Math.max(...(p.steps as Step[]).map((s) => s.day)) + 1} jour(s) · {st.n} patient(s) inclus{st.conform !== null ? ` · ${st.conform} % des étapes conformes` : ""}</p>
            <p className="mt-1 text-xs text-muted">Source : {p.source}</p>
          </Card>); })}
      </div>
      <Card title="Patients en cours de parcours">
        <Table head={["Patient", "Parcours", "Inclus le", "Avancement", "En retard"]} empty="Aucun patient inclus.">
          {list.filter((e) => e.status === "en_cours" && e.admission).map((e) => {
            const p = (pws ?? []).find((x) => x.id === e.pathway_id); const steps = (p?.steps ?? []) as Step[];
            const late = steps.filter((s, i) => dueDate(e.started_at, s.day) < today && !e.done.some((d) => d.step_index === i)).length;
            return (
              <tr key={e.id} data-enrollment={e.admission!.patient.file_number}>
                <Td><Link className="text-primary" href={`/admissions/${e.admission!.id}/parcours`}>{fullName(e.admission!.patient)}</Link></Td>
                <Td>{p?.name}</Td><Td>{dateFr(e.started_at)}</Td><Td>{e.done.length}/{steps.length}</Td>
                <Td>{late ? <Badge tone="danger">{late}</Badge> : <Badge tone="ok">0</Badge>}</Td>
              </tr>);
          })}
        </Table>
      </Card>
    </>
  );
}
