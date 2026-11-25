import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { DOC_KIND, QUALITY_EDITORS, VERSION_STATUS } from "@/lib/process";
import { SimpleText } from "@/components/simple-text";
import { ApprovalTrail } from "@/components/approval-trail";
import { ProcessNav } from "../../nav";
import { ackDoc, reviseDoc, saveDraft, submitDoc } from "../../actions";

export const metadata = { title: "Document qualité" };
const OK: Record<string, string> = { cree: "Brouillon créé : rédigez puis soumettez-le à validation.", enregistre: "Brouillon enregistré.", en_validation: "Document soumis au circuit de validation.",
  applicable: "Document publié : il est diffusé aux personnes concernées.", revision: "Nouvelle version créée en brouillon à partir de la version applicable.", lu: "Lecture enregistrée. Merci." };
type V = { id: string; version: number; body: string; status: string; change_note: string | null; applicable_at: string | null; review_due: string | null; submitted_at: string | null; rejection_note: string | null; author_id: string | null; author: { full_name: string } | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: d } = await supabase.from("qdocs").select("*, process:processes(id, code, name), department:departments(name)").eq("id", id).maybeSingle();
  if (!d) notFound();
  const [{ data: vs }, { data: unread }, { data: stats }, { data: myRead }] = await Promise.all([
    supabase.from("qdoc_versions").select("id, version, body, status, change_note, applicable_at, review_due, submitted_at, rejection_note, author_id, author:profiles!qdoc_versions_author_id_fkey(full_name)").eq("doc_id", id).order("version", { ascending: false }),
    supabase.rpc("my_unread_qdocs"),
    can(staff, QUALITY_EDITORS) ? supabase.rpc("qdoc_read_stats", { p_doc: id }) : Promise.resolve({ data: null }),
    d.current_version_id ? supabase.from("qdoc_reads").select("read_at").eq("version_id", d.current_version_id).eq("user_id", staff.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const versions = (vs ?? []) as unknown as V[];
  const current = versions.find((v) => v.id === d.current_version_id);
  const wip = versions.find((v) => ["brouillon", "en_validation", "rejetee"].includes(v.status));
  const mustRead = ((unread ?? []) as { doc_id: string }[]).some((u) => u.doc_id === id);
  const editor = can(staff, ["admin", "qualite"]);
  const canDraft = wip && ["brouillon", "rejetee"].includes(wip.status) && (wip.author_id === staff.id || editor);
  const s = stats as { attendus: number; lus: number } | null;
  const proc = d.process as { id: string; code: string; name: string } | null;
  return (
    <>
      <PageHeader title={d.title} subtitle={`${d.code} · ${DOC_KIND[d.kind]}${proc ? ` · ${proc.code} ${proc.name}` : ""} · ${(d.department as { name: string } | null)?.name ?? "tout l'établissement"}`} />
      <ProcessNav current="/process/documents" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          {canDraft ? (
            <Card title={`Version ${wip!.version} · ${VERSION_STATUS[wip!.status].label}`}>
              {wip!.status === "rejetee" && wip!.rejection_note && <Notice tone="danger">Motif du refus : {wip!.rejection_note}</Notice>}
              <form action={saveDraft.bind(null, id, wip!.id)} className="flex flex-col gap-3" data-draft-form>
                <Textarea name="body" defaultValue={wip!.body} className="min-h-[26rem] font-mono text-sm" aria-label="Contenu" />
                {wip!.version > 1 && <Field label="Modifications apportées dans cette version"><Input name="change_note" defaultValue={wip!.change_note ?? ""} placeholder="Ex. ajout du délai de 4 heures pour les demandes urgentes" /></Field>}
                <div className="flex flex-wrap gap-2">
                  <Submit variant="secondary">Enregistrer le brouillon</Submit>
                  <Submit formAction={submitDoc.bind(null, id, wip!.id)} data-submit-doc>Soumettre à validation</Submit>
                </div>
              </form>
            </Card>
          ) : current ? (
            <Card title={`Version ${current.version} applicable depuis le ${dateFr(current.applicable_at)}`} actions={<Badge tone="ok">Applicable</Badge>}>
              <div data-doc-body><SimpleText text={current.body} /></div>
            </Card>
          ) : wip ? (
            <Card title={`Version ${wip.version} · ${VERSION_STATUS[wip.status].label}`}><div data-doc-body><SimpleText text={wip.body} /></div></Card>
          ) : null}
          {canDraft && current && (
            <Card title={`Version ${current.version} actuellement applicable`}><SimpleText text={current.body} /></Card>)}
        </div>
        <div className="flex flex-col gap-4">
          {current && (mustRead ? (
            <form action={ackDoc.bind(null, id, current.id)} className="rounded-[var(--radius-card)] border border-primary/40 bg-primary/5 p-4" data-ack>
              <p className="mb-3 text-sm">Ce document vous concerne. Après l&apos;avoir lu, confirmez que vous l&apos;appliquez.</p>
              <Submit className="w-full">J&apos;ai lu et j&apos;applique ce document</Submit>
            </form>
          ) : myRead ? <Notice tone="ok">Lu et signé le {dateTimeFr((myRead as { read_at: string }).read_at)}.</Notice> : null)}
          {wip && wip.status !== "brouillon" && <Card title={`Validation de la version ${wip.version}`}><ApprovalTrail type="document" id={wip.id} /></Card>}
          <Card title="Diffusion et lecture">
            <p className="text-sm">{d.audience.length ? (d.audience as string[]).map((r) => ROLE_LABEL[r as keyof typeof ROLE_LABEL]).join(", ") : "Tout le personnel"}{(d.department as { name: string } | null) ? ` du service ${(d.department as { name: string }).name}` : ""}</p>
            {s && current && (
              <div className="mt-3" data-read-stats>
                <div className="flex justify-between text-sm"><span>Lu et signé</span><span className="font-semibold tabular-nums">{s.lus} / {s.attendus}</span></div>
                <div className="mt-1 h-2 rounded-full bg-line"><div className="h-2 rounded-full bg-primary" style={{ width: `${s.attendus ? Math.round((100 * s.lus) / s.attendus) : 0}%` }} /></div>
              </div>)}
            {current?.review_due && <p className="mt-3 text-sm">Prochaine révision : {current.review_due < new Date().toISOString().slice(0, 10) ? <Badge tone="danger">échue le {dateFr(current.review_due)}</Badge> : dateFr(current.review_due)}</p>}
            {!wip && current && <form action={reviseDoc.bind(null, id)} className="mt-3"><Submit variant="secondary" className="w-full" data-revise>Réviser (nouvelle version)</Submit></form>}
          </Card>
          <Card title="Historique des versions">
            <Table head={["Version", "État", "Auteur"]}>
              {versions.map((v) => (
                <tr key={v.id}><Td>v{v.version}{v.change_note ? <div className="text-xs text-muted">{v.change_note}</div> : null}</Td>
                  <Td><Badge tone={VERSION_STATUS[v.status].tone}>{VERSION_STATUS[v.status].label}</Badge>{v.applicable_at && <div className="text-xs text-muted">{dateFr(v.applicable_at)}</div>}</Td>
                  <Td className="text-sm">{v.author?.full_name ?? "—"}</Td></tr>))}
            </Table>
          </Card>
          {proc && <Link className="text-sm text-primary" href={`/process/${proc.id}`}>← Processus {proc.code} · {proc.name}</Link>}
        </div>
      </div>
    </>
  );
}
