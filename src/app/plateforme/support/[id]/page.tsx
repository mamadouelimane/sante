import Link from "next/link";
import { Badge, Card, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { CATEGORY, PRIORITY, STATUS, late, type Ticket } from "@/lib/support";
import { supportReply } from "../actions";

export const metadata = { title: "Demande" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: t }, { data: msgs }] = await Promise.all([
    supabase.from("support_tickets").select("*, clinic:clinics(name), author:profiles!support_tickets_created_by_fkey(full_name, email, role)").eq("id", id).maybeSingle(),
    supabase.from("support_messages").select("id, author_name, from_support, internal, body, created_at").eq("ticket_id", id).order("created_at"),
  ]);
  if (!t) return <Notice tone="danger">Demande introuvable.</Notice>;
  const T = t as Ticket & { clinic: { name: string }; author: { full_name: string; email: string; role: string } | null }, l = late(T);
  return (
    <>
      <PageHeader title={`${T.number} · ${T.subject}`} subtitle={`${T.clinic?.name} · ${T.author?.full_name ?? ""} (${T.author?.email ?? ""}) · ${CATEGORY[T.category]}`} actions={<Link className="text-sm text-primary" href="/plateforme/support">← Support</Link>} />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-2"><Badge tone={PRIORITY[T.priority].tone}>{PRIORITY[T.priority].label}</Badge><Badge>{STATUS[T.status]}</Badge>{l && <Badge tone="danger">{l}</Badge>}
        <span className="text-xs text-muted">Prise en charge avant le {T.due_response_at ? dateTimeFr(T.due_response_at) : "—"}{T.first_response_at ? ` (faite le ${dateTimeFr(T.first_response_at)})` : ""} · résolution avant le {dateTimeFr(T.due_resolution_at)}</span></div>
      <div className="flex max-w-3xl flex-col gap-3">
        <Card><div className="whitespace-pre-wrap text-sm">{T.description}</div>{T.page_url && <div className="mt-2 text-xs text-muted">Page : {T.page_url}</div>}</Card>
        {(msgs ?? []).map((m) => (
          <div key={m.id} className={`rounded-lg border p-3 text-sm ${m.internal ? "border-warn/40 bg-warn-soft" : m.from_support ? "border-primary/30 bg-primary-soft/40" : "border-line bg-surface"}`}>
            <div className="mb-1 text-xs text-muted"><b>{m.author_name}</b>{m.internal ? " · note interne" : ""} · {dateTimeFr(m.created_at)}</div>
            <div className="whitespace-pre-wrap">{m.body}</div>
          </div>
        ))}
        <Card title="Répondre">
          <form action={supportReply} className="flex flex-col gap-3" data-support-reply>
            <input type="hidden" name="id" value={T.id} />
            <Textarea name="body" rows={4} />
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="internal" value="1" />Note interne (invisible pour l&apos;établissement)</label>
              <Select name="status" defaultValue=""><option value="">État inchangé</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            </div>
            <Submit className="w-fit">Envoyer</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
