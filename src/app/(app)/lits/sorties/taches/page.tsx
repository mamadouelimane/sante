import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CLINICAL, WARD_ROLES } from "@/lib/types";
import { addTask, closeTask, publishPlan } from "./actions";

export const metadata = { title: "Coordination des sorties" };

const kinds: Record<string, string> = {
  medicaments: "Médicaments", rendez_vous: "Rendez-vous", materiel: "Matériel à domicile",
  social: "Démarches sociales", transport: "Transport", resultat: "Résultat en attente",
};

type Task = {
  id: string; kind: string; summary: string; due_on: string; closed_at: string | null;
  outcome: string | null; assignee_id: string; assignee: { full_name: string } | null;
};

export default async function Page({ searchParams }: {
  searchParams: Promise<{ sejour?: string; erreur?: string; ok?: string }>;
}) {
  const staff = await getStaff();
  const { sejour, erreur, ok } = await searchParams;
  const admission = sejour && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(sejour) ? sejour : undefined;
  const db = await createClient();
  const coordinating = can(staff, WARD_ROLES);
  const taskQuery = db.from("discharge_tasks")
    .select("id, kind, summary, due_on, closed_at, outcome, assignee_id, assignee:profiles!discharge_tasks_assignee_id_fkey(full_name)");
  const [tasks, stay, staffList, publications] = await Promise.all([
    (admission ? taskQuery.eq("admission_id", admission) : taskQuery.eq("assignee_id", staff.id).is("closed_at", null))
      .order("closed_at", { nullsFirst: true }).order("due_on").limit(100),
    admission && coordinating ? db.from("admissions").select("id").eq("id", admission).maybeSingle() : null,
    admission && coordinating ? db.from("profiles").select("id, full_name, role").eq("clinic_id", staff.clinic_id)
      .eq("active", true).in("role", ["admin", "medecin", "infirmier", "accueil", "pharmacie", "secretariat", "technique"])
      .order("full_name") : null,
    admission && can(staff, ["medecin", "infirmier"]) ? db.from("discharge_portal_publications")
      .select("id,version,instructions,followup,contact,published_at,retired_at,acknowledged_at")
      .eq("admission_id", admission).order("version", { ascending: false }).limit(10) : null,
  ]);
  const today = todayISO();
  const published = publications?.data?.find((item) => !item.retired_at);
  const canPublish = can(staff, ["medecin"]);

  return <>
    <PageHeader title={admission ? "Plan de sortie" : "Mes actions de sortie"} actions={
      admission ? <Link href="/lits/sorties/taches" className="text-primary underline">Mes actions</Link>
        : coordinating ? <Link href="/lits/sorties" className="text-primary underline">Sorties prévues</Link> : undefined
    } />
    {erreur && <Notice tone="danger">{erreur}</Notice>}
    {ok && <Notice tone="ok">Plan de sortie mis à jour.</Notice>}
    {tasks.error && <Notice tone="danger">Les actions sont indisponibles.</Notice>}
    {admission && stay?.data && <Card title="Attribuer une action" className="mb-4">
      {staffList?.error ? <Notice tone="danger">Les responsables sont indisponibles.</Notice>
        : <form action={addTask.bind(null, admission)} className="flex flex-wrap items-end gap-3">
          <Field label="Action"><Select name="kind" required>
            {Object.entries(kinds).filter(([key]) => key !== "resultat" || can(staff, CLINICAL))
              .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select></Field>
          <Field label="À faire"><Input name="summary" required minLength={3} maxLength={300} /></Field>
          <Field label="Responsable"><Select name="assignee" required defaultValue="">
            <option value="" disabled>Choisir</option>
            {staffList?.data?.map((person) => <option key={person.id} value={person.id}>{person.full_name} · {person.role}</option>)}
          </Select></Field>
          <Field label="Échéance"><Input name="due" type="date" min={today} required /></Field>
          <Submit>Attribuer</Submit>
        </form>}
    </Card>}
    {admission && stay?.data && publications && <Card title="Plan communiqué au patient" className="mb-4">
      {publications.error ? <Notice tone="danger">Le plan partagé est indisponible.</Notice> : <>
        {published ? <div className="mb-3 space-y-2">
          <p>Version {published.version} publiée le {dateTimeFr(published.published_at)}. {published.acknowledged_at
            ? `Lecture confirmée le ${dateTimeFr(published.acknowledged_at)}.` : "Lecture à confirmer par le patient."}</p>
          <p className="whitespace-pre-wrap">{published.instructions}</p>
          {published.followup && <p className="whitespace-pre-wrap">{published.followup}</p>}
          {published.contact && <p>{published.contact}</p>}
        </div> : <p className="mb-3">Aucune version publiée.</p>}
        {canPublish && <>
          <form className="grid gap-3" action={publishPlan.bind(null, admission, published?.id ?? null)}>
            <Field label="Consignes validées pour le patient">
              <textarea required name="instructions" minLength={3} maxLength={4000} rows={5} defaultValue={published?.instructions} className="w-full rounded border border-line p-2" />
            </Field>
            <Field label="Suivi, rendez-vous, transport ou aide à domicile">
              <textarea name="followup" maxLength={2000} rows={3} defaultValue={published?.followup ?? ""} className="w-full rounded border border-line p-2" />
            </Field>
            <Field label="Contact public du service"><Input name="contact" maxLength={300} defaultValue={published?.contact ?? ""} /></Field>
            <Submit>{published ? "Publier une nouvelle version" : "Publier dans le portail"}</Submit>
          </form>
          {published && <form className="mt-2" action={publishPlan.bind(null, admission, published.id)}>
            <Submit name="intent" value="withdraw" variant="secondary">Retirer du portail</Submit>
          </form>}
        </>}
        {!!publications.data?.length && <details className="mt-3">
          <summary>Historique des publications</summary>
          <ul className="mt-2 space-y-2">{publications.data.map((item) => <li key={item.id}>
            Version {item.version} · {dateTimeFr(item.published_at)} · {item.retired_at ? "Retirée ou remplacée" : "Publiée"}
            {item.acknowledged_at && ` · Lecture confirmée le ${dateTimeFr(item.acknowledged_at)}`}
          </li>)}</ul>
        </details>}
      </>}
    </Card>}
    <Table head={["Action", "Responsable", "Échéance", "Suite donnée"]} empty="Aucune action dans cette vue.">
      {((tasks.data ?? []) as unknown as Task[]).map((task) => <tr key={task.id}>
        <Td><strong>{kinds[task.kind]}</strong><p>{task.summary}</p></Td>
        <Td>{task.assignee?.full_name ?? "—"}</Td>
        <Td><Badge tone={task.closed_at ? "ok" : task.due_on < today ? "danger" : "neutral"}>{dateFr(task.due_on)}</Badge></Td>
        <Td>{task.closed_at ? task.outcome : task.assignee_id === staff.id
          ? <form action={closeTask.bind(null, task.id, admission)} className="flex flex-wrap items-end gap-2">
            <Field label="Suite donnée"><Input name="outcome" required minLength={3} maxLength={300} /></Field>
            <Submit>Marquer réalisée</Submit>
          </form> : "En attente"}</Td>
      </tr>)}
    </Table>
  </>;
}
