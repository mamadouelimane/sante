import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateTimeFr, dateFr } from "@/lib/format";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { moveCoordinationCase, transferCoordinationCase } from "../actions";

const STATUS: Record<string, string> = { ouvert: "En cours", bloque: "Bloqué", termine: "Terminé", annule: "Annulé" };
const EVENTS: Record<string, string> = { creation: "Dossier ouvert", valider: "Étape confirmée", bloquer: "Blocage signalé", reprendre: "Reprise confirmée", annuler: "Dossier annulé", transfert: "Responsable changé" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const [{ id }, sp, staff, db] = await Promise.all([params, searchParams, getStaff(), createClient()]);
  const { data: work, error } = await db.from("coordination_cases").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error("Impossible de charger le dossier de coordination.");
  if (!work) notFound();
  const [{ data: template }, { data: history, error: historyError }] = await Promise.all([
    db.from("coordination_templates").select("name, actors, exceptions, indicators").eq("code", work.workflow_code).maybeSingle(),
    db.from("coordination_events").select("id,event,step_index,reason,occurred_at").eq("case_id", id).order("id", { ascending: false }),
  ]);
  const canAdvance = (work.state === "ouvert" || work.state === "bloque") &&
    (work.assigned_to === staff.id || can(staff, ["admin", "direction"]));
  const { data: mappings } = canAdvance ? await db.from("coordination_service_templates").select("service_code")
    .eq("workflow_code", work.workflow_code) : { data: [] };
  const codes = (mappings ?? []).map((mapping) => mapping.service_code);
  const { data: departments } = codes.length ? await db.from("departments").select("id, name")
    .eq("clinic_id", staff.clinic_id).eq("active", true).in("code", codes) : { data: [] };
  const departmentNames = new Map((departments ?? []).map((department) => [department.id, department.name]));
  const { data: recipients } = departmentNames.size ? await db.from("profiles").select("id, department_id, full_name")
    .eq("clinic_id", staff.clinic_id).eq("active", true).in("department_id", [...departmentNames.keys()]).order("full_name") : { data: [] };
  const routes: Record<string, [string, string]> = {
    W01: ["/rendez-vous", "Rendez-vous"], W02: ["/urgences", "Urgences"], W03: ["/lits", "Gestion des lits"],
    W04: ["/opd", "Consultations"], W05: ["/soins", "Soins"], W06: ["/labo", "Laboratoire"],
    W07: ["/pharmacie", "Pharmacie"], W08: ["/banque-de-sang", "Banque de sang"], W09: ["/bloc", "Bloc"],
    W10: ["/oncologie", "Oncologie"], W11: ["/dialyse", "Dialyse"], W12: ["/programmes", "Programmes"],
    W13: ["/reeducation", "Rééducation"], W14: ["/maternite", "Maternité"], W15: ["/sterilisation", "Stérilisation"],
    W16: ["/surveillance", "Surveillance"], W17: ["/morgue", "Morgue"], W18: ["/caisse", "Caisse"],
    W19: ["/tiers-payant", "Tiers payant"], W20: ["/achats", "Achats"], W21: ["/maintenance", "Maintenance"],
    W22: ["/rh", "Ressources humaines"], W23: ["/qualite", "Qualité"], W24: ["/logistique", "Logistique"],
    W25: ["/comptabilite", "Comptabilité"], W26: ["/secretariat", "Secrétariat"], W27: ["/pilotage", "Pilotage"],
    W28: ["/support", "Support"],
  };
  const moduleLink = routes[work.workflow_code];
  const move = moveCoordinationCase.bind(null, id, work.revision);

  return (
    <>
      <PageHeader title={`${template?.name ?? work.workflow_code} — ${work.reference}`}
        subtitle={work.due_on ? `Échéance ${dateFr(work.due_on)}` : undefined}
        actions={<>
          {moduleLink && <LinkButton href={moduleLink[0]} variant="secondary">{moduleLink[1]}</LinkButton>}
          <LinkButton href="/process/coordination" variant="secondary">Coordination</LinkButton>
        </>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="Étapes" className="mb-6">
        <Badge tone={work.state === "bloque" ? "warn" : work.state === "termine" ? "ok" : "neutral"}>{STATUS[work.state]}</Badge>
        <ol className="my-4 list-decimal space-y-1 pl-6 text-sm">
          {(work.steps as string[]).map((step, index) => (
            <li key={index} className={index + 1 === work.step_index ? "font-bold" : undefined}>
              {step}{(index + 1 < work.step_index || work.state === "termine") && <span className="ml-2 text-ok">Confirmée</span>}
            </li>
          ))}
        </ol>
        {template && <div className="space-y-1 text-sm text-muted">
          <p><strong>Acteurs.</strong> {template.actors}</p>
          <p><strong>Exceptions.</strong> {template.exceptions}</p>
          <p><strong>Indicateurs.</strong> {template.indicators}</p>
        </div>}
        {canAdvance && (
          <form action={move.bind(null, work.state === "bloque" ? "reprendre" : "valider")} className="mt-4 flex flex-wrap items-end gap-2">
            <Field label="Motif opérationnel (obligatoire pour bloquer ou annuler)">
              <Input name="reason" maxLength={250} />
            </Field>
            <Submit>{work.state === "bloque" ? "Reprendre" : "Confirmer l’étape effectuée"}</Submit>
            {work.state === "ouvert" && <Submit variant="secondary" formAction={move.bind(null, "bloquer")}>Bloquer</Submit>}
            <Submit variant="ghost" formAction={move.bind(null, "annuler")}>Annuler le dossier</Submit>
          </form>
        )}
        {canAdvance && (recipients ?? []).some((person) => person.id !== work.assigned_to) && (
          <form action={transferCoordinationCase.bind(null, id, work.revision)} className="mt-4 flex flex-wrap items-end gap-2">
            <Field label="Passer le relais">
              <Select name="assignee" required defaultValue="">
                <option value="">Choisir un responsable</option>
                {(recipients ?? []).filter((person) => person.id !== work.assigned_to).map((person) => (
                  <option key={person.id} value={person.id}>{person.full_name} — {departmentNames.get(person.department_id)}</option>
                ))}
              </Select>
            </Field>
            <Submit variant="secondary">Transférer</Submit>
          </form>
        )}
      </Card>
      <Card title="Historique">
        {historyError && <Notice tone="danger">L’historique n’a pas pu être chargé.</Notice>}
        <Table head={["Date", "Action", "Étape", "Motif"]} empty="Aucune action enregistrée.">
          {(history ?? []).map((entry) => (
            <tr key={entry.id}>
              <Td>{dateTimeFr(entry.occurred_at)}</Td><Td>{EVENTS[entry.event]}</Td>
              <Td>{entry.step_index}</Td><Td>{entry.reason ?? "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
