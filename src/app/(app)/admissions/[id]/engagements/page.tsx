import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { saveCommitment } from "./actions";

const categories = { sortie: "Préparation de sortie", resultat: "Résultat à suivre", transport: "Transport", suivi: "Relais et suivi" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erreur?: string }>;
}) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const db = await createClient();
  const [admission, tasks, owners] = await Promise.all([
    db.from("admissions").select("number").eq("id", id).maybeSingle(),
    db.from("admission_commitments").select("*").eq("admission_id", id).order("due_on"),
    db.from("profiles").select("id, full_name").eq("active", true).eq("clinic_id", staff.clinic_id)
      .or("role.in.(admin,medecin,infirmier),extra_roles.ov.{admin,medecin,infirmier}").order("full_name"),
  ]);
  if (!admission.data) notFound();
  const writable = can(staff, ["admin", "medecin", "infirmier"]);
  const action = saveCommitment.bind(null, id);
  const today = new Date().toISOString().slice(0, 10);
  return <>
    <PageHeader title="Engagements du séjour" subtitle={`Séjour nº ${admission.data.number}`}
      actions={<Link href={`/admissions/${id}`} className="text-primary">Retour au séjour</Link>} />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">Engagement enregistré.</Notice>}
    {(tasks.error || owners.error) && <Notice tone="danger">Chargement incomplet des engagements ou des responsables.</Notice>}
    <Table head={["Engagement", "Responsable", "Échéance", "Suivi"]} empty="Aucun engagement saisi.">
      {(tasks.data ?? []).map((task) => <tr key={task.id}>
        <Td>{task.title}<div className="text-xs text-muted">{categories[task.category as keyof typeof categories]}</div></Td>
        <Td>{owners.data?.find((owner) => owner.id === task.owner_id)?.full_name ?? task.owner_id}</Td>
        <Td>{task.due_on}{!task.completed_at && task.due_on < today && <span className="ml-2 text-danger">En retard</span>}</Td>
        <Td>{task.completed_at ? task.evidence : writable && (task.owner_id === staff.id || can(staff, ["admin"])) ?
          <form action={action} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={task.id} />
            <Input name="evidence" required minLength={3} maxLength={500} aria-label="Suite donnée" placeholder="Suite donnée" />
            <Submit variant="secondary">Clôturer</Submit>
          </form> : "À traiter"}</Td>
      </tr>)}
    </Table>
    {writable && <Card title="Ajouter un engagement" className="mt-5">
      <form action={action} className="flex flex-wrap items-end gap-3">
        <Field label="Catégorie"><Select name="category">{Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select></Field>
        <Field label="Action attendue"><Input name="title" required minLength={3} maxLength={160} /></Field>
        <Field label="Responsable"><Select name="owner" required defaultValue={staff.id}>
          {(owners.data ?? []).map((owner) => <option key={owner.id} value={owner.id}>{owner.full_name}</option>)}
        </Select></Field>
        <Field label="Échéance"><Input name="due" type="date" required /></Field>
        <Submit>Ajouter</Submit>
      </form>
    </Card>}
  </>;
}
