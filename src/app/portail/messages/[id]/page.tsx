import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { PortalNav } from "@/components/portal-nav";
import { dateTimeFr } from "@/lib/format";
import { MSG_CATEGORY, MSG_MAX } from "@/lib/patient-messages";
import { portalReply } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Conversation — portail patient", robots: { index: false } };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = createServiceClient();
  const { data: t } = await db.from("message_threads").select("id, subject, category, status, patient_unread").eq("id", id).eq("patient_id", s.patient_id).maybeSingle();
  if (!t) notFound();
  const { data: msgs } = await db.from("messages").select("id, author_kind, body, created_at, author:profiles(full_name, role)").eq("thread_id", id).order("created_at");
  if (t.patient_unread) await db.rpc("portal_message_read", { p_patient: s.patient_id, p_thread: id });
  type M = { id: string; author_kind: string; body: string; created_at: string; author: { full_name: string; role: string } | null };
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6" data-fil-patient>
      <Link href="/portail/messages" className="text-sm text-primary">← Mes messages</Link>
      <div><h1 className="text-xl font-bold">{t.subject}</h1><p className="text-sm text-muted">{MSG_CATEGORY[t.category]}{t.status === "clos" ? " · conversation close" : ""}</p></div>
      {sp.ok && <p className="rounded-lg bg-ok-soft p-3 text-sm">Message envoyé à l&apos;équipe.</p>}
      {sp.erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger" data-erreur>{sp.erreur}</p>}
      <ol className="flex flex-col gap-3">
        {((msgs ?? []) as unknown as M[]).map((m) => (
          <li key={m.id} data-message={m.author_kind} className={`max-w-[85%] rounded-2xl p-3 ${m.author_kind === "patient" ? "self-end bg-primary text-white" : "self-start border border-line bg-surface"}`}>
            <p className="whitespace-pre-line">{m.body}</p>
            <p className={`mt-1 text-xs ${m.author_kind === "patient" ? "text-white/80" : "text-muted"}`}>{m.author_kind === "patient" ? "Vous" : m.author?.full_name ?? "L'équipe"} · {dateTimeFr(m.created_at)}</p>
          </li>
        ))}
      </ol>
      {t.status === "ouvert" ? (
        <form action={portalReply.bind(null, id)} className="flex flex-col gap-2">
          <textarea name="body" rows={3} maxLength={MSG_MAX} aria-label="Votre réponse" className="w-full rounded-lg border border-line bg-surface px-3 py-2.5" placeholder="Votre réponse" />
          <button className="self-end rounded-lg bg-primary px-4 py-2 font-semibold text-white">Envoyer</button>
        </form>
      ) : <p className="text-sm text-muted">Cette conversation est close. <Link className="text-primary" href="/portail/messages?nouveau=1">Écrire un nouveau message</Link></p>}
      <PortalNav active="messages" />
    </main>
  );
}
