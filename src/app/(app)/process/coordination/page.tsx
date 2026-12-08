import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr, todayISO } from "@/lib/format";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ProcessNav } from "../nav";
import { openCoordinationCase } from "./actions";

export const metadata = { title: "Coordination des workflows" };

const STATUS: Record<string, string> = {
  ouvert: "En cours", bloque: "Bloqué", termine: "Terminé", annule: "Annulé",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ service?: string; erreur?: string; vue?: string }> }) {
  const [staff, sp, db] = await Promise.all([getStaff(), searchParams, createClient()]);
  const isManager = can(staff, ["admin", "direction"]);
  const archived = sp.vue === "archives";
  let departmentsQuery = db.from("departments").select("id, code, name")
    .eq("clinic_id", staff.clinic_id).eq("active", true).order("name");
  if (!isManager) departmentsQuery = departmentsQuery.eq("id", staff.department_id ?? "00000000-0000-0000-0000-000000000000");

  const [{ data: departments, error: departmentError }, { data: cases, error: casesError }, { data: templates }] = await Promise.all([
    departmentsQuery,
    db.from("coordination_cases").select("id, reference, workflow_code, step_index, steps, state, due_on, department_id")
      .in("state", archived ? ["termine", "annule"] : ["ouvert", "bloque"]).order("due_on", { nullsFirst: false }).order("opened_at", { ascending: false }).limit(100),
    db.from("coordination_templates").select("code, name").order("code"),
  ]);

  const selected = (departments ?? []).find((d) => d.id === sp.service) ?? (departments ?? [])[0];
  const [mapping, assignees] = selected ? await Promise.all([
    db.from("coordination_service_templates").select("workflow_code, name, focus")
      .eq("service_code", selected.code).order("workflow_code"),
    db.from("profiles").select("id, full_name").eq("clinic_id", staff.clinic_id)
      .eq("department_id", selected.id).eq("active", true).order("full_name"),
  ]) : [null, null];
  const names = new Map((templates ?? []).map((t) => [t.code, t.name]));
  const today = todayISO();

  return (
    <>
      <PageHeader title="Coordination des workflows" subtitle="Suivre les étapes, les échéances et les blocages des services." />
      <ProcessNav current="/process/coordination" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(departmentError || casesError || mapping?.error || assignees?.error) && <Notice tone="danger">Une partie des données n’a pas pu être chargée.</Notice>}
      <Card title="Ouvrir un dossier de coordination" className="mb-6">
        {(departments ?? []).length > 1 && (
          <form className="mb-4 flex items-end gap-2">
            <Field label="Service">
              <Select name="service" defaultValue={selected?.id}>
                {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            <Submit variant="secondary">Afficher</Submit>
          </form>
        )}
        {selected && mapping?.data?.length && assignees?.data?.length ? (
          <>
            <p className="mb-3 text-sm text-muted">{selected.name}. Utilisez une référence interne et consignez les informations cliniques dans le dossier métier.</p>
            <form action={openCoordinationCase.bind(null, selected.id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Workflow">
                <Select name="workflow" required>
                  {mapping.data.map((m) => <option key={m.workflow_code} value={m.workflow_code}>{m.workflow_code} — {names.get(m.workflow_code) ?? m.name}</option>)}
                </Select>
              </Field>
              <Field label="Référence interne">
                <Input name="reference" pattern="[A-Za-z0-9_\-]+" maxLength={40} required />
              </Field>
              <Field label="Responsable">
                <Select name="assignee" required defaultValue={staff.id}>
                  {assignees.data.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}
                </Select>
              </Field>
              <Field label="Échéance"><Input name="due" type="date" /></Field>
              <div><Submit>Ouvrir le dossier</Submit></div>
            </form>
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold">Applications et fonctions du service</summary>
              <ul className="mt-2 space-y-2 text-sm">
                {[...new Map(mapping.data.map((m) => [m.name, m.focus])).entries()].map(([name, focus]) => (
                  <li key={name}><strong>{name}.</strong> {focus}</li>
                ))}
              </ul>
            </details>
          </>
        ) : <p className="text-sm text-muted">Un service rattaché, un workflow et un responsable actif sont nécessaires.</p>}
      </Card>
      <Card title={archived ? "Dossiers clôturés" : "Dossiers actifs"}>
        <Link className="mb-3 inline-block text-sm font-semibold text-primary" href={archived ? "/process/coordination" : "/process/coordination?vue=archives"}>
          {archived ? "Voir les dossiers actifs" : "Voir les dossiers clôturés"}
        </Link>
        <Table head={["Référence", "Workflow", "Étape attendue", "Échéance", "Statut"]} empty="Aucun dossier accessible dans cette vue.">
          {(cases ?? []).map((c) => (
            <tr key={c.id}>
              <Td><Link className="font-semibold text-primary" href={`/process/coordination/${c.id}`}>{c.reference}</Link></Td>
              <Td>{names.get(c.workflow_code) ?? c.workflow_code}</Td>
              <Td>{c.steps[c.step_index - 1]}</Td>
              <Td><span className={c.due_on && c.due_on < today ? "text-danger" : undefined}>{c.due_on ? dateFr(c.due_on) : "—"}</span></Td>
              <Td><Badge tone={c.state === "bloque" ? "warn" : "info"}>{STATUS[c.state]}</Badge></Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
