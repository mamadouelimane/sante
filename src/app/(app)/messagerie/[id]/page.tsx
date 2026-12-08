import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateTimeFr, fullName } from "@/lib/format";
import { MSG_CATEGORY, MSG_MAX } from "@/lib/patient-messages";
import { acceptHandoff, replyThread, setThreadFollowUp, threadAction, transferThread } from "../actions";
import { ReplyDraft } from "@/components/reply-draft";
import { aiOn, getAi } from "@/lib/ai-settings";

export const metadata = { title: "Conversation patient" };
const OK: Record<string, string> = { accepte: "Prise en charge confirmée.", transfert: "Conversation transférée.", echeance: "Échéance mise à jour.", repondu: "Réponse publiée dans l’espace patient.", prendre: "Conversation prise en charge.", clore: "Conversation close.", rouvrir: "Conversation rouverte." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("message_threads").select("id, subject, category, status, staff_unread, assigned_to, follow_up_due, created_at, patient_id, patient:patients(id, first_name, last_name, file_number, birth_date, allergies), agent:profiles!message_threads_assigned_to_fkey(full_name)").eq("id", id).maybeSingle();
  if (!t) notFound();
  await logAccess(t.patient_id, "messagerie", id);
  const draftOn = aiOn(await getAi(supabase), "reponse");
  const { data: msgs } = await supabase.from("messages").select("id, author_kind, body, created_at, author:profiles(full_name)").eq("thread_id", id).order("created_at");
  if (t.staff_unread && t.assigned_to === me.id) await supabase.rpc("staff_message_action", { p_thread: id, p_action: "lu" });
  const p = t.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] };
  type M = { id: string; author_kind: string; body: string; created_at: string; author: { full_name: string } | null };
  const open = t.status === "ouvert";
  const canManage = open && (t.assigned_to === me.id || can(me, ["admin"]));
  const [{ data: handoffs, error: handoffError }, { data: eligible }, { data: sms, error: smsError }] = await Promise.all([
    supabase.from("patient_message_handoffs").select("id,recipient_id,recipient_name,reason,transferred_at,accepted_at")
      .eq("thread_id", id).order("id", { ascending: false }).limit(50),
    canManage ? supabase.from("profiles").select("id,full_name,role,extra_roles").eq("clinic_id", me.clinic_id)
      .eq("active", true).order("full_name").limit(1000) : Promise.resolve({ data: [] }),
    supabase.rpc("patient_thread_sms_status", { p_thread: id }),
  ]);
  const currentHandoff = handoffs?.[0];
  const byMessage = new Map(((sms ?? []) as { message_id: string; status: string }[]).map((entry) => [entry.message_id, entry.status]));
  const smsLabels: Record<string, string> = { a_envoyer: "En attente d’envoi", envoye: "Transmis à l’opérateur", simule: "Envoi simulé", echec: "Échec d’envoi", annule: "Envoi annulé" };
  const roles = ["admin", "medecin", "infirmier", "accueil"];
  const recipients = (eligible ?? []).filter((person) => person.id !== t.assigned_to &&
    (roles.includes(person.role) || (person.extra_roles ?? []).some((role: string) => roles.includes(role))));
  return (
    <>
      <PageHeader title={t.subject} subtitle={`${MSG_CATEGORY[t.category]} · ouverte le ${dateTimeFr(t.created_at)}`}
        actions={<Link href="/messagerie" className="text-sm text-primary">← Messagerie</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {smsError && <Notice tone="warn">Le suivi des SMS est indisponible.</Notice>}
          <ol className="flex flex-col gap-3">
            {((msgs ?? []) as unknown as M[]).map((m) => (
              <li key={m.id} data-message={m.author_kind} className={`max-w-[85%] rounded-2xl p-3 ${m.author_kind === "equipe" ? "self-end bg-primary text-white" : "self-start border border-line bg-surface"}`}>
                <p className="whitespace-pre-line">{m.body}</p>
                {byMessage.has(m.id) && <div className="mt-1"><Badge tone={byMessage.get(m.id) === "echec" ? "danger" : "neutral"}>
                  SMS : {smsLabels[byMessage.get(m.id)!]}
                </Badge></div>}
                <p className={`mt-1 text-xs ${m.author_kind === "equipe" ? "text-white/80" : "text-muted"}`}>{m.author_kind === "equipe" ? m.author?.full_name : fullName(p)} · {dateTimeFr(m.created_at)}</p>
              </li>
            ))}
          </ol>
          {open ? (
            <form action={replyThread.bind(null, id)} className="flex flex-col gap-2" data-repondre>
              <textarea name="body" rows={5} maxLength={MSG_MAX} aria-label="Réponse" className="w-full rounded-lg border border-line bg-surface px-3 py-2" placeholder="Votre réponse au patient" />
              {draftOn && <ReplyDraft threadId={id} />}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="close" value="1" /> Clore la conversation après cette réponse</label>
              <Submit className="self-end">Envoyer la réponse</Submit>
            </form>
          ) : <Notice tone="info">Conversation close.</Notice>}
        </div>
        <Card title="Patient">
          <p className="font-semibold"><Link href={`/patients/${p.id}`} className="text-primary underline">{fullName(p)}</Link></p>
          <p className="text-sm text-muted">{p.file_number}</p>
          {(p.allergies ?? []).length > 0 && <p className="mt-2 text-sm font-semibold text-danger">Allergies : {p.allergies.join(", ")}</p>}
          <p className="mt-4 text-sm">Pris en charge par : <b>{(t.agent as unknown as { full_name: string } | null)?.full_name ?? "personne"}</b></p>
          <div className="mt-3 flex flex-wrap gap-2">
            {open && t.assigned_to !== me.id && <form action={threadAction.bind(null, id, "prendre")}><Submit variant="secondary">Prendre en charge</Submit></form>}
            {open && <form action={threadAction.bind(null, id, "clore")}><Submit variant="secondary">Clore</Submit></form>}
            {!open && <form action={threadAction.bind(null, id, "rouvrir")}><Submit variant="secondary">Rouvrir</Submit></form>}
          </div>
          {canManage && (
            <form action={setThreadFollowUp.bind(null, id)} className="mt-4 space-y-2">
              <Field label="Échéance de suivi"><Input type="date" name="due" defaultValue={t.follow_up_due ?? ""} /></Field>
              <Submit variant="secondary">Enregistrer l’échéance</Submit>
            </form>
          )}
          {canManage && recipients.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold">Transférer la conversation</summary>
              <form action={transferThread.bind(null, id, t.assigned_to)} className="mt-2 space-y-2">
                <Field label="Nouveau responsable">
                  <Select name="recipient" required defaultValue=""><option value="">Choisir un agent</option>
                    {recipients.map((person) => <option key={person.id} value={person.id}>{person.full_name}</option>)}
                  </Select>
                </Field>
                <Field label="Motif interne"><Textarea name="reason" minLength={5} maxLength={250} required /></Field>
                <Submit variant="secondary">Transférer</Submit>
              </form>
            </details>
          )}
          {open && t.assigned_to === me.id && currentHandoff?.recipient_id === me.id && !currentHandoff.accepted_at && (
            <form action={acceptHandoff.bind(null, id, currentHandoff.id)} className="mt-4">
              <Submit>Confirmer la prise en charge</Submit>
            </form>
          )}
          {handoffError && <p className="mt-3 text-sm text-danger">Historique des transferts indisponible.</p>}
          {(handoffs ?? []).length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-semibold">Derniers transferts</summary>
              <ol className="mt-2 space-y-2 text-sm">
                {(handoffs ?? []).map((entry) => (
                  <li key={entry.id}><strong>{entry.recipient_name}</strong> — {dateTimeFr(entry.transferred_at)}<p>{entry.reason}</p><p className="text-xs text-muted">{entry.accepted_at ? `Accepté le ${dateTimeFr(entry.accepted_at)}` : "Prise en charge non confirmée"}</p></li>
                ))}
              </ol>
            </details>
          )}
          <p className="mt-4 text-xs text-muted">{t.status === "clos" ? <Badge>Close</Badge> : null} Ne répondez jamais à une urgence par message : demandez au patient de se présenter ou appelez-le.</p>
        </Card>
      </div>
    </>
  );
}
