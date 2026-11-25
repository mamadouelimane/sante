import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { COMM_TEAM } from "@/lib/communication";
import { CommNav } from "../../nav";
import { postMessage } from "../../actions";
import { Refresher } from "../refresher";

export const metadata = { title: "Conversation" };
const time = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("chat_threads").select("id, kind, title, members:chat_members(user_id, profile:profiles(full_name))").eq("id", id).maybeSingle();
  if (!t) notFound();
  await supabase.rpc("chat_mark_read", { p_thread: id });
  const [{ data: msgs }, { data: unread }] = await Promise.all([
    supabase.from("chat_messages").select("id, body, created_at, author_id, author:profiles(full_name)").eq("thread_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.rpc("chat_unread"),
  ]);
  const members = (t.members as unknown as { user_id: string; profile: { full_name: string } | null }[]);
  const title = t.title ?? members.filter((m) => m.user_id !== staff.id).map((m) => m.profile?.full_name).join(", ");
  const list = [...((msgs ?? []) as unknown as { id: string; body: string; created_at: string; author_id: string | null; author: { full_name: string } | null }[])].reverse();
  return (
    <>
      <PageHeader title={`${t.kind === "service" ? "# " : ""}${title}`} subtitle={`${members.length} participant${members.length > 1 ? "s" : ""}${t.kind !== "direct" ? ` : ${members.map((m) => m.profile?.full_name).join(", ")}` : ""}`} />
      <CommNav current="/communication/messages" team={can(staff, COMM_TEAM)} unread={Number(unread ?? 0)} />
      <Refresher />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mx-auto flex max-w-3xl flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4" data-chat>
        {list.length === 0 && <p className="py-6 text-center text-sm text-muted">Écrivez le premier message.</p>}
        {list.map((m, i) => {
          const mine = m.author_id === staff.id;
          const showName = !mine && list[i - 1]?.author_id !== m.author_id;
          return (
            <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`} data-msg={mine ? "moi" : "autre"}>
              {showName && <span className="mb-0.5 text-xs font-semibold text-ink-2">{m.author?.full_name ?? "—"}</span>}
              <div className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[15px] ${mine ? "rounded-br-sm bg-primary text-white" : "rounded-bl-sm bg-bg"}`}>{m.body}</div>
              <span className="mt-0.5 text-[11px] text-muted">{time(m.created_at)}</span>
            </div>);
        })}
        <form id="fin" action={postMessage.bind(null, id)} className="mt-2 flex items-end gap-2 border-t border-line pt-3" data-chat-form>
          <Textarea name="body" rows={2} required placeholder="Votre message" className="flex-1" aria-label="Message" />
          <Submit>Envoyer</Submit>
        </form>
      </div>
      <p className="mt-3 text-center text-xs text-muted">Pas de données de patients identifiantes dans la messagerie : utilisez le dossier patient. <Link className="text-primary" href="/communication/messages">Toutes les conversations</Link></p>
    </>
  );
}
