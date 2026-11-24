import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { CATEGORY, PRIORITY, STATUS, late, type Ticket } from "@/lib/support";
import { rateTicket, replyTicket } from "../actions";

export const metadata = { title: "Demande d'assistance" };
const OK: Record<string, string> = { cree: "Demande envoyée au support.", reponse: "Message envoyé.", merci: "Merci pour votre évaluation." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: t }, { data: msgs }] = await Promise.all([
    supabase.from("support_tickets").select("*").eq("id", id).maybeSingle(),
    supabase.from("support_messages").select("id, author_name, from_support, body, created_at").eq("ticket_id", id).order("created_at"),
  ]);
  if (!t) return <Notice tone="danger">Demande introuvable.</Notice>;
  const T = t as Ticket, l = late(T), closed = ["resolu", "clos"].includes(T.status);
  return (
    <>
      <PageHeader title={`${T.number} · ${T.subject}`} subtitle={`${CATEGORY[T.category]} · ouverte le ${dateTimeFr(T.created_at)}`} actions={<Link className="text-sm text-primary" href="/support">← Mes demandes</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2" data-ticket-status={T.status}><Badge tone={PRIORITY[T.priority].tone}>{PRIORITY[T.priority].label}</Badge><Badge>{STATUS[T.status]}</Badge>{l && <Badge tone="danger">{l}</Badge>}
        <span className="text-xs text-muted">Engagement : {PRIORITY[T.priority].sla} · résolution attendue avant le {dateTimeFr(T.due_resolution_at)}</span></div>
      <div className="flex max-w-3xl flex-col gap-3">
        <Card><div className="whitespace-pre-wrap text-sm">{T.description}</div>{T.page_url && <div className="mt-2 text-xs text-muted">Page : {T.page_url}</div>}</Card>
        {(msgs ?? []).map((m) => (
          <div key={m.id} className={`rounded-lg border p-3 text-sm ${m.from_support ? "border-primary/30 bg-primary-soft/40" : "border-line bg-surface"}`} data-msg={m.from_support ? "support" : "client"}>
            <div className="mb-1 text-xs text-muted"><b>{m.from_support ? `Support Gravity Santé (${m.author_name})` : m.author_name}</b> · {dateTimeFr(m.created_at)}</div>
            <div className="whitespace-pre-wrap">{m.body}</div>
          </div>
        ))}
        <Card title={closed ? "Rouvrir la demande" : "Répondre"}>
          <form action={replyTicket} className="flex flex-col gap-3" data-reply-form>
            <input type="hidden" name="id" value={T.id} />
            <Textarea name="body" rows={3} placeholder="Votre message" />
            <Select name="status" defaultValue=""><option value="">{closed ? "Laisser résolue" : "Garder ouverte"}</option>{closed ? <option value="ouvert">Rouvrir (le problème persiste)</option> : <option value="clos">Clore : mon problème est réglé</option>}</Select>
            <Submit className="w-fit">Envoyer</Submit>
          </form>
        </Card>
        {closed && !T.satisfaction && (
          <Card title="Votre avis sur la réponse du support">
            <div className="flex flex-wrap gap-2" data-rate>
              {[1, 2, 3, 4, 5].map((n) => (
                <form key={n} action={rateTicket}><input type="hidden" name="id" value={T.id} /><input type="hidden" name="score" value={n} />
                  <button className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-primary" aria-label={`${n} sur 5`}>{"★".repeat(n)}</button></form>))}
            </div>
          </Card>)}
        {T.satisfaction && <p className="text-sm text-muted">Votre évaluation : {"★".repeat(T.satisfaction)}</p>}
      </div>
    </>
  );
}
