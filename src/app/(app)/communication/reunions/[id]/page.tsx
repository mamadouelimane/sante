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
import Link from "next/link";
import { LinkButton } from "@/components/ui";
import { VISIO_URL } from "@/lib/telehealth";
import { deleteRecording, initPv, setMeetingMode } from "../meeting-actions";
import { Recorder } from "../recorder";

export const metadata = { title: "Réunion" };
const PV_STATUS: Record<string, { label: string; tone: "neutral" | "warn" | "ok" }> = { brouillon: { label: "En rédaction", tone: "neutral" }, a_signer: { label: "À signer", tone: "warn" }, signe: { label: "Signé", tone: "ok" } };
const MODE: Record<string, string> = { presentiel: "En salle", visio: "Visioconférence", hybride: "Salle et visioconférence" };
const dur = (s: number | null) => (s === null ? "" : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`);
const OK: Record<string, string> = { enregistrement_supprime: "Enregistrement supprimé.", mode: "Format de la réunion mis à jour.", creee: "Réunion créée : les convocations sont envoyées.", reponse: "Réponse enregistrée.", cr: "Compte rendu enregistré (non diffusé).", diffuse: "Compte rendu diffusé aux participants ; les responsables d'actions sont prévenus.", action: "Action enregistrée.", annulee: "Réunion annulée : les participants sont prévenus.", piece: "Pièce jointe ajoutée." };
const ROLE: Record<string, string> = { president: "Président(e)", secretaire: "Secrétaire de séance", participant: "" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: m } = await supabase.from("meetings").select("*, organizer:profiles!meetings_organizer_id_fkey(full_name), department:departments(name)").eq("id", id).maybeSingle();
  if (!m) notFound();
  const [{ data: parts }, { data: acts }, { data: editor }, { data: recs }, { data: pv }] = await Promise.all([
    supabase.from("meeting_participants").select("user_id, role, response, present, profile:profiles(full_name)").eq("meeting_id", id),
    supabase.from("meeting_actions").select("id, title, due_date, status, owner_id, owner:profiles(full_name)").eq("meeting_id", id).order("created_at"),
    supabase.rpc("meeting_can_edit", { p_meeting: id }),
    supabase.from("meeting_recordings").select("id, kind, source, mime, size, duration_s, status, started_at, retain_until, consent_note, starter:profiles!meeting_recordings_started_by_fkey(full_name)").eq("meeting_id", id).order("started_at"),
    supabase.from("meeting_pv").select("number, status").eq("meeting_id", id).maybeSingle(),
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
        <Badge tone="info">{MODE[m.mode] ?? "En salle"}</Badge>
        {m.online_link && <a className="text-sm font-semibold text-primary underline" href={m.online_link} target="_blank" rel="noreferrer">Lien externe de la visioconférence</a>}
      </div>
      {m.mode !== "presentiel" && m.status !== "annulee" && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-primary/5 p-4" data-visio-card>
          <div className="flex-1 text-sm"><div className="font-semibold">Visioconférence de la réunion</div><div className="text-muted">Salle privée réservée aux participants ; caméra et micro sont demandés à l&apos;entrée.</div></div>
          <LinkButton href={`/communication/reunions/${id}/visio`} data-join-visio>Rejoindre</LinkButton>
          <a className="text-sm text-primary underline" href={`${VISIO_URL}/${m.video_room}`} target="_blank" rel="noreferrer">Ouvrir dans un nouvel onglet</a>
        </div>)}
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
          <Card title="Procès-verbal">
            {pv ? (
              <div className="flex items-center justify-between gap-3 text-sm" data-pv-card>
                <span>{pv.number ? `PV ${pv.number}` : "Procès-verbal"} <Badge tone={PV_STATUS[pv.status].tone}>{PV_STATUS[pv.status].label}</Badge></span>
                <Link className="font-semibold text-primary" href={`/communication/reunions/${id}/pv`}>Ouvrir</Link>
              </div>
            ) : canEdit && m.status !== "annulee" ? (
              <form action={initPv.bind(null, id)}><p className="mb-2 text-sm text-muted">Document officiel, numéroté et signé par le président et le secrétaire de séance.</p><Submit variant="secondary" data-init-pv>Rédiger le procès-verbal</Submit></form>
            ) : <p className="text-sm text-muted">Pas encore de procès-verbal.</p>}
          </Card>
          <Card title="Enregistrements">
            <ul className="mb-3 space-y-3" data-recordings>
              {((recs ?? []) as unknown as { id: string; kind: string; source: string; mime: string; size: number; duration_s: number | null; status: string; started_at: string; retain_until: string; consent_note: string; starter: { full_name: string } | null }[]).map((r) => (
                <li key={r.id} className="rounded-[12px] border border-line p-3 text-sm" data-recording={r.status}>
                  <div className="flex items-center justify-between gap-2"><span className="font-semibold">{r.source === "import" ? "Fichier importé" : r.source === "visio" ? "Visioconférence" : "Salle"} · {dateTimeFr(r.started_at)}</span>
                    {r.status === "en_cours" ? <Badge tone="warn">En cours</Badge> : <span className="text-xs text-muted">{dur(r.duration_s)} · {(r.size / 1048576).toFixed(1)} Mo</span>}</div>
                  {r.status === "termine" && (r.kind === "video"
                    ? <video controls preload="none" className="mt-2 w-full rounded" src={`/api/communication/enregistrements/${r.id}`} />
                    : <audio controls preload="none" className="mt-2 w-full" src={`/api/communication/enregistrements/${r.id}`} />)}
                  <div className="mt-1 text-xs text-muted">{r.starter?.full_name ?? ""} · conservé jusqu&apos;au {dateFr(r.retain_until)} · <a className="text-primary underline" href={`/api/communication/enregistrements/${r.id}?telecharger=1`}>télécharger</a></div>
                  {canEdit && <form action={deleteRecording.bind(null, id, r.id)} className="mt-1"><button className="text-xs text-danger underline">Supprimer</button></form>}
                </li>))}
              {(recs ?? []).length === 0 && <li className="text-sm text-muted">Aucun enregistrement.</li>}
            </ul>
            {canEdit && m.status !== "annulee" && <Recorder meetingId={id} visio={m.mode !== "presentiel"} />}
          </Card>
          {canEdit && m.status === "planifiee" && (
            <Card title="Format">
              <form action={setMeetingMode.bind(null, id)} className="flex gap-2"><Select name="mode" defaultValue={m.mode}>{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select><Submit variant="secondary">Changer</Submit></form>
            </Card>)}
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
