import Link from "next/link";
import { Badge, Card, LinkButton, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { COMM_TEAM, MAIL_OFFICE, MAIL_STATUS, MEETING_KIND, NOTE_KIND, RESPONSE } from "@/lib/communication";
import { CommNav } from "./nav";
import { respondMeeting } from "./actions";

export const metadata = { title: "Communication" };

export default async function Page() {
  const staff = await getStaff();
  const supabase = await createClient();
  const office = can(staff, MAIL_OFFICE);
  const { data: me } = await supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle();
  const in14 = new Date(Date.now() + 14 * 864e5).toISOString();
  const [{ data: notes }, { data: unreadNotes }, { data: unread }, { data: parts }, { data: myMail }, { count: toImpute }, { data: actions }] = await Promise.all([
    supabase.from("staff_notes").select("id, number, kind, title, published_at, pinned").eq("status", "publiee").order("pinned", { ascending: false }).order("published_at", { ascending: false }).limit(6),
    supabase.rpc("my_unread_notes"),
    supabase.rpc("chat_unread"),
    supabase.from("meeting_participants").select("response, meeting:meetings!inner(id, title, kind, starts_at, location, status)").eq("user_id", staff.id).gte("meeting.starts_at", new Date(Date.now() - 3 * 3600e3).toISOString()).lte("meeting.starts_at", in14).eq("meeting.status", "planifiee"),
    supabase.from("mail_items").select("id, number, subject, correspondent, status, due_date, urgent").eq("direction", "entrant").in("status", ["impute", "en_traitement"])
      .or(`assignee_id.eq.${staff.id}${me?.department_id ? `,and(assignee_id.is.null,department_id.eq.${me.department_id})` : ""}`).order("due_date", { ascending: true, nullsFirst: false }).limit(10),
    office ? supabase.from("mail_items").select("id", { count: "exact", head: true }).eq("direction", "entrant").eq("status", "enregistre") : Promise.resolve({ count: null }),
    supabase.from("meeting_actions").select("id, title, due_date, meeting:meetings(id, title)").eq("owner_id", staff.id).eq("status", "a_faire").order("due_date", { nullsFirst: false }).limit(10),
  ]);
  const { data: trainings } = await supabase.from("training_sessions").select("id, starts_at, place, course:training_courses(title)").eq("status", "planifiee").gte("starts_at", new Date().toISOString()).lte("starts_at", new Date(Date.now() + 30 * 864e5).toISOString()).order("starts_at").limit(5);
  const toRead = new Set(((unreadNotes ?? []) as { note_id: string }[]).map((n) => n.note_id));
  const meets = ((parts ?? []) as unknown as { response: string; meeting: { id: string; title: string; kind: string; starts_at: string; location: string | null } }[]).sort((a, b) => a.meeting.starts_at.localeCompare(b.meeting.starts_at));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Communication" subtitle="Notes et informations, messagerie, réunions et courrier de l'établissement"
        actions={<div className="flex gap-2"><LinkButton variant="secondary" href="/communication/messages">Écrire à un collègue</LinkButton><LinkButton href="/communication/reunions?vue=nouvelle">+ Réunion</LinkButton></div>} />
      <CommNav current="/communication" team={can(staff, COMM_TEAM)} unread={Number(unread ?? 0)} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <Card title="Notes et informations" actions={<Link className="text-sm font-semibold text-primary" href="/communication/notes">Tout voir</Link>}>
            <ul className="divide-y divide-line" data-comm-notes>
              {(notes ?? []).map((n) => (
                <li key={n.id} className="flex items-start justify-between gap-3 py-3">
                  <div><Link className="font-semibold hover:text-primary" href={`/communication/notes/${n.id}`}>{n.title}</Link>{n.pinned && <span className="ml-2"><Badge tone="primary">Épinglée</Badge></span>}
                    <div className="text-xs text-muted">{NOTE_KIND[n.kind]} {n.number} · {dateFr(n.published_at)}</div></div>
                  {toRead.has(n.id) && <Badge tone="warn">À lire</Badge>}
                </li>))}
              {(notes ?? []).length === 0 && <li className="py-3 text-sm text-muted">Aucune note publiée.</li>}
            </ul>
          </Card>
          <Card title="Courrier à traiter">
            {office && (toImpute ?? 0) > 0 && <p className="mb-3 text-sm"><Link className="font-semibold text-primary" href="/communication/courrier?statut=enregistre">{toImpute} courrier(s) arrivé(s) à imputer</Link></p>}
            <ul className="divide-y divide-line text-sm" data-my-mail>
              {(myMail ?? []).map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 py-2">
                  <div><Link className="font-semibold text-primary" href={`/communication/courrier/${m.id}`}>{m.subject}</Link><div className="text-xs text-muted">{m.number} · {m.correspondent}</div></div>
                  <div className="text-right">{m.urgent && <Badge tone="danger">Urgent</Badge>} <Badge tone={MAIL_STATUS[m.status].tone}>{MAIL_STATUS[m.status].label}</Badge>
                    {m.due_date && <div className={`text-xs ${m.due_date < today ? "font-semibold text-danger" : "text-muted"}`}>avant le {dateFr(m.due_date)}</div>}</div>
                </li>))}
              {(myMail ?? []).length === 0 && <li className="py-2 text-muted">Aucun courrier imputé à vous ou à votre service.</li>}
            </ul>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card title="Mes prochaines réunions">
            <ul className="space-y-3" data-my-meetings>
              {meets.map(({ meeting: m, response }) => (
                <li key={m.id} className="rounded-[12px] border border-line p-3">
                  <Link className="font-semibold hover:text-primary" href={`/communication/reunions/${m.id}`}>{m.title}</Link>
                  <div className="text-xs text-muted">{MEETING_KIND[m.kind]} · {dateTimeFr(m.starts_at)}{m.location ? ` · ${m.location}` : ""}</div>
                  <div className="mt-2 flex items-center gap-2">
                    <Badge tone={RESPONSE[response].tone}>{RESPONSE[response].label}</Badge>
                    {response === "en_attente" && <>
                      <form action={respondMeeting.bind(null, m.id, "accepte")}><Submit variant="secondary" className="h-8 px-3 py-0 text-xs">Je serai présent(e)</Submit></form>
                      <form action={respondMeeting.bind(null, m.id, "decline")}><Submit variant="ghost" className="h-8 px-3 py-0 text-xs">Excusé(e)</Submit></form></>}
                  </div>
                </li>))}
              {meets.length === 0 && <li className="text-sm text-muted">Aucune réunion dans les 14 prochains jours.</li>}
            </ul>
          </Card>
          <Card title="Formations à venir" actions={<Link className="text-sm font-semibold text-primary" href="/formation-continue/cours">Cours en ligne</Link>}>
            <ul className="space-y-2 text-sm" data-comm-trainings>
              {((trainings ?? []) as unknown as { id: string; starts_at: string; place: string | null; course: { title: string } | null }[]).map((t) => (
                <li key={t.id}><Link className="font-semibold hover:text-primary" href="/formation-continue?vue=sessions">{t.course?.title}</Link><div className="text-xs text-muted">{dateTimeFr(t.starts_at)}{t.place ? ` · ${t.place}` : ""}</div></li>))}
              {(trainings ?? []).length === 0 && <li className="text-muted">Aucune session dans les 30 prochains jours.</li>}
            </ul>
          </Card>
          <Card title="Mes actions décidées en réunion">
            <ul className="space-y-2 text-sm">
              {((actions ?? []) as unknown as { id: string; title: string; due_date: string | null; meeting: { id: string; title: string } }[]).map((a) => (
                <li key={a.id}>{a.title}<div className="text-xs text-muted"><Link className="text-primary" href={`/communication/reunions/${a.meeting.id}`}>{a.meeting.title}</Link>{a.due_date ? ` · échéance ${dateFr(a.due_date)}` : ""}</div></li>))}
              {(actions ?? []).length === 0 && <li className="text-muted">Aucune action en cours.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
