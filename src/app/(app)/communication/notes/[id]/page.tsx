import { notFound } from "next/navigation";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { COMM_TEAM, NOTE_KIND, NOTE_STATUS } from "@/lib/communication";
import { SimpleText } from "@/components/simple-text";
import { ApprovalTrail } from "@/components/approval-trail";
import { PrintButton } from "@/components/print-button";
import { CommNav } from "../../nav";
import { Attachments } from "../../attachments";
import { NoteFields } from "../note-form";
import { ackNote, archiveNote, saveNote, submitNote } from "../../actions";

export const metadata = { title: "Note" };
const OK: Record<string, string> = { creee: "Brouillon créé : relisez-le puis soumettez-le.", enregistree: "Brouillon enregistré.", en_validation: "Note soumise à validation.", publiee: "Note publiée et diffusée.", lue: "Lecture enregistrée. Merci.", archivee: "Note archivée.", piece: "Pièce jointe ajoutée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const team = can(staff, COMM_TEAM);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: n } = await supabase.from("staff_notes").select("*, department:departments(name), author:profiles!staff_notes_author_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!n) notFound();
  const [{ data: unread }, { data: read }, { data: stats }, { data: deps }] = await Promise.all([
    supabase.rpc("my_unread_notes"),
    supabase.from("staff_note_reads").select("read_at").eq("note_id", id).eq("user_id", staff.id).maybeSingle(),
    team || n.author_id === staff.id ? supabase.rpc("note_read_stats", { p_note: id }) : Promise.resolve({ data: null }),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
  ]);
  const mustRead = ((unread ?? []) as { note_id: string }[]).some((u) => u.note_id === id);
  const draft = ["brouillon", "rejetee"].includes(n.status) && (n.author_id === staff.id || team);
  const s = stats as { attendus: number; lus: number } | null;
  return (
    <>
      <PageHeader title={n.title} subtitle={`${NOTE_KIND[n.kind]}${n.number ? ` n° ${n.number}` : ""}${n.published_at ? ` du ${dateFr(n.published_at)}` : ""} · ${(n.department as { name: string } | null)?.name ?? "tout l'établissement"}`}
        actions={n.status === "publiee" ? <PrintButton /> : undefined} />
      <CommNav current="/communication/notes" team={team} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {n.status === "rejetee" && n.rejection_note && <Notice tone="danger">Motif du refus : {n.rejection_note}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          {draft ? (
            <form action={saveNote.bind(null, id)} data-note-draft>
              <Card title={NOTE_STATUS[n.status].label}><NoteFields deps={deps ?? []} team={team} n={{ ...n, audience: n.audience as string[] }} /></Card>
              <div className="mt-4 flex flex-wrap gap-2"><Submit variant="secondary">Enregistrer</Submit><Submit formAction={submitNote.bind(null, id)} data-submit-note>Soumettre pour publication</Submit></div>
            </form>
          ) : (
            <Card>
              <article data-note-body>
                <SimpleText text={n.body} />
                {n.signatory && <p className="mt-8 text-right font-semibold">{n.signatory}</p>}
              </article>
            </Card>)}
        </div>
        <div className="flex flex-col gap-4 print:hidden">
          {mustRead && (
            <form action={ackNote.bind(null, id)} className="rounded-[var(--radius-card)] border border-primary/40 bg-primary/5 p-4" data-ack-note>
              <p className="mb-3 text-sm">Cette note vous est adressée. Confirmez que vous en avez pris connaissance.</p>
              <Submit className="w-full">J&apos;ai pris connaissance de cette note</Submit>
            </form>)}
          {read && <Notice tone="ok">Lue le {dateTimeFr((read as { read_at: string }).read_at)}.</Notice>}
          <Card title="Diffusion">
            <p className="text-sm">{(n.audience as string[]).length ? (n.audience as string[]).map((r) => ROLE_LABEL[r as keyof typeof ROLE_LABEL]).join(", ") : "Tout le personnel"}{(n.department as { name: string } | null) ? ` · ${(n.department as { name: string }).name}` : ""}</p>
            {s && n.status === "publiee" && n.require_ack && (
              <div className="mt-3" data-note-stats>
                <div className="flex justify-between text-sm"><span>Accusés de lecture</span><span className="font-semibold tabular-nums">{s.lus} / {s.attendus}</span></div>
                <div className="mt-1 h-2 rounded-full bg-line"><div className="h-2 rounded-full bg-primary" style={{ width: `${s.attendus ? Math.round((100 * s.lus) / s.attendus) : 0}%` }} /></div>
              </div>)}
            <p className="mt-3 text-xs text-muted">Rédigée par {(n.author as { full_name: string } | null)?.full_name ?? "—"}{n.expires_on ? ` · valable jusqu'au ${dateFr(n.expires_on)}` : ""}</p>
            {team && n.status === "publiee" && <form action={archiveNote.bind(null, id)} className="mt-3"><Submit variant="ghost" className="w-full">Archiver</Submit></form>}
          </Card>
          {n.status !== "brouillon" && <Card title="Validation"><ApprovalTrail type="note" id={id} /></Card>}
          <Card title="Annexes"><Attachments type="note" id={id} back={`/communication/notes/${id}`} canAdd={draft} /></Card>
        </div>
      </div>
    </>
  );
}
