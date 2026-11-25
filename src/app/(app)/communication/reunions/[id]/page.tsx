import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { COMM_TEAM, MEETING_KIND, MEETING_STATUS, RESPONSE } from "@/lib/communication";
import { SimpleText } from "@/components/simple-text";
import { CommNav } from "../../nav";
import { Attachments } from "../../attachments";
import { addAction, cancelMeeting, respondMeeting, saveMinutes, toggleAction } from "../../actions";

export const metadata = { title: "Réunion" };
const OK: Record<string, string> = { creee: "Réunion créée : les convocations sont envoyées.", reponse: "Réponse enregistrée.", cr: "Compte rendu enregistré (non diffusé).", diffuse: "Compte rendu diffusé aux participants ; les responsables d'actions sont prévenus.", action: "Action enregistrée.", annulee: "Réunion annulée : les participants sont prévenus.", piece: "Pièce jointe ajoutée." };
const ROLE: Record<string, string> = { president: "Président(e)", secretaire: "Secrétaire de séance", participant: "" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: m } = await supabase.from("meetings").select("*, organizer:profiles!meetings_organizer_id_fkey(full_name), department:departments(name)").eq("id", id).maybeSingle();
  if (!m) notFound();
  const [{ data: parts }, { data: acts }, { data: editor }] = await Promise.all([
    supabase.from("meeting_participants").select("user_id, role, response, present, profile:profiles(full_name)").eq("meeting_id", id),
    supabase.from("meeting_actions").select("id, title, due_date, status, owner_id, owner:profiles(full_name)").eq("meeting_id", id).order("created_at"),
    supabase.rpc("meeting_can_edit", { p_meeting: id }),
  ]);
  const ps = ((parts ?? []) as unknown as { user_id: string; role: string; response: string; present: boolean | null; profile: { full_name: string } | null }[]).sort((a, b) => (a.role === "president" ? -1 : b.role === "president" ? 1 : (a.profile?.full_name ?? "").localeCompare(b.profile?.full_name ?? "")));
  const mine = ps.find((p) => p.user_id === staff.id);
  const canEdit = !!editor;
  const published = !!m.minutes_published_at;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title={m.title} subtitle={`${MEETING_KIND[m.kind]} · ${dateTimeFr(m.starts_at)}${m.ends_at ? ` – ${new Date(m.ends_at).toISOString().slice(11, 16)}` : ""}${m.location ? ` · ${m.location}` : ""}`} />
      <CommNav current="/communication/reunions" team={can(staff, COMM_TEAM)} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {m.status === "annulee" && <Notice tone="warn">Réunion annulée{m.cancel_reason ? ` : ${m.cancel_reason}` : ""}.</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-2" data-meeting-status={m.status}>
        <Badge tone={MEETING_STATUS[m.status].tone}>{MEETING_STATUS[m.status].label}</Badge>
        <span className="text-sm text-muted">Organisée par {(m.organizer as { full_name: string } | null)?.full_name ?? "—"}{(m.department as { name: string } | null) ? ` · ${(m.department as { name: string }).name}` : ""}</span>
        {m.online_link && <a className="text-sm font-semibold text-primary underline" href={m.online_link} target="_blank" rel="noreferrer">Rejoindre en visioconférence</a>}
      </div>
      {mine && m.status === "planifiee" && (
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-line bg-surface p-3" data-respond>
          <span className="text-sm">Votre réponse : <Badge tone={RESPONSE[mine.response].tone}>{RESPONSE[mine.response].label}</Badge></span>
          <form action={respondMeeting.bind(null, id, "accepte")}><Submit variant="secondary" className="h-9 px-3 py-0">Je serai présent(e)</Submit></form>
          <form action={respondMeeting.bind(null, id, "decline")}><Submit variant="ghost" className="h-9 px-3 py-0">Je m&apos;excuse</Submit></form>
        </div>)}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card title="Ordre du jour">{m.agenda ? <SimpleText text={m.agenda} /> : <p className="text-sm text-muted">Non renseigné.</p>}</Card>
          {canEdit && !published && m.status !== "annulee" ? (
            <Card title="Compte rendu">
              <form action={saveMinutes.bind(null, id, false)} className="flex flex-col gap-4" data-minutes-form>
                <fieldset><legend className="mb-2 text-sm font-semibold">Présents</legend>
                  <div className="grid gap-1 text-sm sm:grid-cols-2">{ps.map((p) => <label key={p.user_id} className="flex items-center gap-2"><input type="checkbox" name="present" value={p.user_id} defaultChecked={p.present ?? p.response === "accepte"} />{p.profile?.full_name}</label>)}</div></fieldset>
                <Textarea name="minutes" rows={12} defaultValue={m.minutes ?? (m.agenda ? `${m.agenda}\n\n## Décisions\n- ` : "")} aria-label="Compte rendu" className="font-mono text-sm" />
                <div className="flex flex-wrap gap-2"><Submit variant="secondary">Enregistrer</Submit><Submit formAction={saveMinutes.bind(null, id, true)} data-publish-minutes>Diffuser le compte rendu</Submit></div>
              </form>
            </Card>
          ) : (
            <Card title={published ? `Compte rendu diffusé le ${dateFr(m.minutes_published_at)}` : "Compte rendu"}>
              <div data-minutes>{m.minutes ? <SimpleText text={m.minutes} /> : <p className="text-sm text-muted">Pas encore diffusé.</p>}</div>
            </Card>)}
          <Card title="Actions décidées">
            <Table head={["Action", "Responsable", "Échéance", ""]} empty="Aucune action.">
              {((acts ?? []) as unknown as { id: string; title: string; due_date: string | null; status: string; owner_id: string | null; owner: { full_name: string } | null }[]).map((a) => (
                <tr key={a.id} data-action={a.status}>
                  <Td className={a.status === "fait" ? "text-muted line-through" : ""}>{a.title}</Td><Td className="text-sm">{a.owner?.full_name ?? "—"}</Td>
                  <Td className={`text-sm ${a.status !== "fait" && a.due_date && a.due_date < today ? "font-semibold text-danger" : ""}`}>{a.due_date ? dateFr(a.due_date) : "—"}</Td>
                  <Td>{(canEdit || a.owner_id === staff.id) && <form action={toggleAction.bind(null, id, a.id, a.status !== "fait")}><Submit variant="ghost" className="h-8 px-2 py-0 text-xs">{a.status === "fait" ? "Rouvrir" : "Fait"}</Submit></form>}</Td>
                </tr>))}
            </Table>
            {canEdit && (
              <form action={addAction.bind(null, id)} className="mt-4 grid gap-2 sm:grid-cols-[2fr_1.4fr_1fr_auto]" data-action-form>
                <Field label="Action"><Input name="title" required /></Field>
                <Field label="Responsable"><Select name="owner_id"><option value="">—</option>{ps.map((p) => <option key={p.user_id} value={p.user_id}>{p.profile?.full_name}</option>)}</Select></Field>
                <Field label="Échéance"><Input type="date" name="due_date" /></Field>
                <div className="flex items-end"><Submit variant="secondary">Ajouter</Submit></div>
              </form>)}
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card title={`Participants (${ps.length})`}>
            <ul className="space-y-2 text-sm" data-participants>
              {ps.map((p) => (
                <li key={p.user_id} className="flex items-center justify-between gap-2">
                  <span>{p.profile?.full_name}{ROLE[p.role] && <span className="text-xs text-muted"> · {ROLE[p.role]}</span>}</span>
                  {m.status === "tenue" && p.present !== null ? <Badge tone={p.present ? "ok" : "neutral"}>{p.present ? "Présent(e)" : "Absent(e)"}</Badge> : <Badge tone={RESPONSE[p.response].tone}>{RESPONSE[p.response].label}</Badge>}
                </li>))}
            </ul>
            {m.external_participants && <p className="mt-3 text-sm"><span className="text-muted">Extérieurs : </span>{m.external_participants}</p>}
          </Card>
          <Card title="Documents"><Attachments type="reunion" id={id} back={`/communication/reunions/${id}`} canAdd={canEdit} /></Card>
          {canEdit && m.status === "planifiee" && (
            <Card title="Annuler la réunion">
              <form action={cancelMeeting.bind(null, id)} className="flex flex-col gap-2"><Input name="reason" placeholder="Motif" aria-label="Motif" /><Submit variant="ghost">Annuler et prévenir les participants</Submit></form>
            </Card>)}
        </div>
      </div>
    </>
  );
}
