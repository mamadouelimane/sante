import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { COMM_TEAM } from "@/lib/communication";
import { CommNav } from "../nav";
import { createGroup, openDirect, openService } from "../actions";

export const metadata = { title: "Messagerie interne" };
type T = { id: string; kind: string; title: string | null; last_message_at: string; members: { user_id: string; last_read_at: string; profile: { full_name: string } | null }[]; messages: { body: string; created_at: string; author_id: string }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: threads }, { data: people }, { data: me }, { data: unread }] = await Promise.all([
    supabase.from("chat_threads").select("id, kind, title, last_message_at, members:chat_members(user_id, last_read_at, profile:profiles(full_name)), messages:chat_messages(body, created_at, author_id)")
      .order("last_message_at", { ascending: false }).order("created_at", { referencedTable: "chat_messages", ascending: false }).limit(1, { referencedTable: "chat_messages" }).limit(100),
    supabase.from("profiles").select("id, full_name, role").eq("active", true).neq("id", staff.id).order("full_name").limit(1000),
    supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle(),
    supabase.rpc("chat_unread"),
  ]);
  const list = (threads ?? []) as unknown as T[];
  const name = (t: T) => t.title ?? t.members.filter((m) => m.user_id !== staff.id).map((m) => m.profile?.full_name).join(", ");
  const { data: dept } = me?.department_id ? await supabase.from("departments").select("name").eq("id", me.department_id).maybeSingle() : { data: null };
  return (
    <>
      <PageHeader title="Messagerie interne" subtitle="Échanges entre collègues : conversations directes, groupes de travail et fil de votre service" />
      <CommNav current="/communication/messages" team={can(staff, COMM_TEAM)} unread={Number(unread ?? 0)} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title="Conversations">
          <ul className="divide-y divide-line" data-threads>
            {list.map((t) => {
              const mine = t.members.find((m) => m.user_id === staff.id);
              const last = t.messages[0];
              const isUnread = !!last && last.author_id !== staff.id && mine && last.created_at > mine.last_read_at;
              return (
                <li key={t.id} data-thread={name(t)}>
                  <Link href={`/communication/messages/${t.id}`} className="flex items-start justify-between gap-3 py-3 hover:bg-bg/60">
                    <div className="min-w-0">
                      <div className={`truncate ${isUnread ? "font-bold" : "font-semibold"}`}>{t.kind === "service" ? "# " : t.kind === "groupe" ? "◆ " : ""}{name(t)}</div>
                      <div className="truncate text-sm text-muted">{last ? last.body : "Aucun message"}</div>
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted">{last ? dateTimeFr(last.created_at) : ""}{isUnread && <div className="mt-1 ml-auto h-2.5 w-2.5 rounded-full bg-primary" aria-label="Non lu" />}</div>
                  </Link>
                </li>);
            })}
            {list.length === 0 && <li className="py-3 text-sm text-muted">Aucune conversation. Écrivez à un collègue ci-contre.</li>}
          </ul>
        </Card>
        <div className="flex flex-col gap-6">
          <Card title="Écrire à un collègue">
            <form action={openDirect} className="flex gap-2" data-direct-form>
              <Select name="user_id" required defaultValue="" aria-label="Collègue"><option value="" disabled>Choisir…</option>{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select>
              <Submit>Ouvrir</Submit>
            </form>
          </Card>
          {me?.department_id && (
            <Card title="Fil de mon service">
              <p className="mb-3 text-sm text-muted">Tous les agents rattachés à {dept?.name ?? "votre service"} reçoivent les messages de ce fil.</p>
              <form action={openService.bind(null, me.department_id)}><Submit variant="secondary" data-service-thread>Ouvrir le fil {dept?.name ?? ""}</Submit></form>
            </Card>)}
          <Card title="Créer un groupe">
            <form action={createGroup} className="flex flex-col gap-3" data-group-form>
              <Field label="Nom du groupe"><Input name="title" required placeholder="Ex. Préparation de la visite du ministère" /></Field>
              <Field label="Membres" hint="Ctrl ou Cmd pour en choisir plusieurs"><select name="members" multiple size={8} className="w-full rounded-[10px] border border-line-strong bg-surface p-2 text-sm">{(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
              <Submit variant="secondary">Créer le groupe</Submit>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
