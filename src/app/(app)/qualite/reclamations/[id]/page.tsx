import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Notice, PageHeader, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { COMPLAINT_CATEGORY, COMPLAINT_CHANNEL, COMPLAINT_SEVERITY, COMPLAINT_STATUS, COMPLAINT_WRITE, RELATION } from "@/lib/complaints";
import { complaintToIncident, updateComplaint } from "../actions";

export const metadata = { title: "Réclamation" };
const OK: Record<string, string> = { cree: "Réclamation enregistrée. L’accusé de réception part si un numéro est connu et la messagerie active.", prendre: "Prise en charge.", repondre: "Réponse enregistrée ; le réclamant est prévenu par message.", clore: "Réclamation close." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(COMPLAINT_WRITE);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("complaints").select("*, patient:patients(id, first_name, last_name, file_number), department:departments(name), assignee:profiles!complaints_assigned_to_fkey(full_name), responder:profiles!complaints_responded_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data: msgs } = await supabase.from("outbound_messages").select("status, created_at, dedupe_key").like("dedupe_key", `reclamation:${id}:%`);
  const p = c.patient as { id: string; first_name: string; last_name: string; file_number: string } | null;
  const late = ["recue", "en_cours"].includes(c.status) && new Date(c.due_at) < new Date();
  return (
    <>
      <PageHeader title={`Réclamation n° ${c.number}`} subtitle={`${c.complainant} (${RELATION[c.relation]}) · ${COMPLAINT_CHANNEL[c.channel]} · ${dateTimeFr(c.received_at)}`}
        actions={<Link className="text-sm text-primary" href="/qualite/reclamations">Toutes les réclamations</Link>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {late && <Notice tone="danger">Délai de réponse dépassé depuis le {dateFr(c.due_at)}{c.escalated_at ? " — signalée à la direction." : "."}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2" data-status={c.status}>
        <Badge tone={COMPLAINT_STATUS[c.status].tone}>{COMPLAINT_STATUS[c.status].label}</Badge>
        <Badge tone={COMPLAINT_SEVERITY[c.severity].tone}>{COMPLAINT_SEVERITY[c.severity].label}</Badge>
        <Badge>{COMPLAINT_CATEGORY[c.category]}</Badge>
        <Badge>Réponse attendue le {dateFr(c.due_at)}</Badge>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Objet"><p className="whitespace-pre-wrap text-sm">{c.description}</p>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-muted">
              {p && <><dt>Patient</dt><dd><Link className="text-primary" href={`/patients/${p.id}`}>{fullName(p)} ({p.file_number})</Link></dd></>}
              {c.department && <><dt>Service</dt><dd>{(c.department as { name: string }).name}</dd></>}
              <dt>Téléphone</dt><dd>{c.phone ?? "non renseigné"}</dd>
              {c.assignee && <><dt>Suivie par</dt><dd>{(c.assignee as { full_name: string }).full_name}</dd></>}
            </dl>
          </Card>
          {c.response ? (
            <Card title="Réponse apportée"><p className="whitespace-pre-wrap text-sm" data-response>{c.response}</p>
              <p className="mt-2 text-xs text-muted">{dateTimeFr(c.responded_at)}{c.responder ? ` — ${(c.responder as { full_name: string }).full_name}` : ""}</p></Card>
          ) : (
            <Card title="Répondre">
              <form action={updateComplaint.bind(null, id)} className="flex flex-col gap-3">
                <input type="hidden" name="action" value="repondre" />
                <Textarea name="response" rows={5} required placeholder="Réponse apportée au réclamant (entretien, explication, mesure prise)…" />
                <Button>Enregistrer la réponse et prévenir le réclamant</Button>
              </form>
            </Card>)}
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Suivi">
            <div className="flex flex-col gap-2">
              {c.status === "recue" && <form action={updateComplaint.bind(null, id)}><input type="hidden" name="action" value="prendre" /><Button variant="secondary" className="w-full">Prendre en charge</Button></form>}
              {c.status === "repondue" && <form action={updateComplaint.bind(null, id)}><input type="hidden" name="action" value="clore" /><Button variant="secondary" className="w-full">Clore</Button></form>}
              {c.incident_id ? <Link className="text-sm text-primary" href={`/qualite/evenements/${c.incident_id}`}>Événement indésirable lié</Link>
                : can(staff, ["admin", "qualite"]) && <form action={complaintToIncident.bind(null, id)}><Button variant="secondary" className="w-full">Déclarer en événement indésirable</Button></form>}
            </div>
          </Card>
          <Card title="Messages au réclamant">
            {(msgs ?? []).length ? <ul className="text-sm" data-messages>{(msgs ?? []).map((m) => <li key={m.dedupe_key}>{m.dedupe_key!.endsWith(":accuse") ? "Accusé de réception" : "Avis de réponse"} — {dateTimeFr(m.created_at)} ({m.status})</li>)}</ul>
              : <p className="text-sm text-muted">Aucun message (pas de numéro, messagerie désactivée ou accusé désactivé).</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
