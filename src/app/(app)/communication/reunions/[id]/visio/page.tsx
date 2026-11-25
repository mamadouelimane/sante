import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Notice } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { visioSrc, VISIO_URL } from "@/lib/telehealth";
import { SimpleText } from "@/components/simple-text";
import { Recorder } from "../../recorder";

export const metadata = { title: "Visioconférence" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: m } = await supabase.from("meetings").select("id, title, starts_at, agenda, status, video_room, mode").eq("id", id).maybeSingle();
  if (!m) notFound();
  const [{ data: editor }, { data: me }] = await Promise.all([supabase.rpc("meeting_can_edit", { p_meeting: id }), supabase.from("profiles").select("full_name").eq("id", staff.id).maybeSingle()]);
  const publicJitsi = VISIO_URL === "https://meet.jit.si";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link href={`/communication/reunions/${id}`} className="text-sm text-primary">← {m.title}</Link><div className="text-sm text-muted">{dateTimeFr(m.starts_at)}</div></div>
        <a className="text-sm text-primary underline" href={`${VISIO_URL}/${m.video_room}`} target="_blank" rel="noreferrer">Ouvrir dans un nouvel onglet</a>
      </div>
      {m.status === "annulee" ? <Notice tone="warn">Réunion annulée.</Notice> : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <iframe data-visio-frame src={visioSrc(m.video_room ?? `gs-${id}`, me?.full_name ?? "Participant")} allow="camera; microphone; fullscreen; display-capture; autoplay"
            className="h-[72vh] w-full rounded-[var(--radius-card)] border border-line bg-black" title="Visioconférence" />
          <div className="flex flex-col gap-4">
            {publicJitsi && <Notice tone="info">Serveur public meet.jit.si : la visioconférence intégrée peut être limitée dans le temps. Pour l&apos;usage officiel, déclarez le serveur de visioconférence du ministère (NEXT_PUBLIC_VISIO_URL) ou ouvrez la salle dans un nouvel onglet.</Notice>}
            {editor && <Card title="Enregistrer"><Recorder meetingId={id} visio /></Card>}
            <Card title="Ordre du jour">{m.agenda ? <SimpleText text={m.agenda} /> : <p className="text-sm text-muted">Non renseigné.</p>}</Card>
          </div>
        </div>)}
    </div>
  );
}
