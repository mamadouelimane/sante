import { notFound } from "next/navigation";
import { Card, Field, Input, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateTimeFr } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { acknowledgeTransferReport, addTransferAttachment, sendTransferDocument } from "./actions";

export const metadata = { title: "Dossier de transfert" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>>;
}) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: doc, error } = await supabase.rpc("read_er_transfer_documents", { p_transfer: id }).maybeSingle<{
    number: string; status: string; origin: boolean; letter: string | null; summary: string | null;
    sent_at: string | null; sender: string | null; report: string | null; reported_at: string | null; reporter: string | null;
  }>();
  if (error && error.code !== "22P02") throw new Error("Dossier de transfert indisponible.");
  if (!doc) notFound();
  const { data: attachmentData, error: indexError } = await supabase.rpc("er_transfer_attachment_index", { p_transfer: id });
  const index = attachmentData as {
    files: { id: string; filename: string; size: number }[]; acknowledged_at: string | null; acknowledged_by: string | null;
  } | null;
  if (indexError) throw new Error("Pièces jointes indisponibles.");

  return <>
    <PageHeader title={`Dossier du transfert ${doc.number}`}
      actions={<LinkButton variant="secondary" href={doc.origin ? `/lits/transferts-externes/${id}` : "/lits/transferts-externes/entrants"}>Retour au suivi</LinkButton>} />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">{sp.ok === "piece" ? "Pièce jointe ajoutée." : sp.ok === "lecture" ? "Accusé de lecture enregistré." : "Transmission enregistrée."}</Notice>}
    <div className="grid gap-4">
      <Card title="Lettre et résumé médical">
        {doc.sent_at ? <div className="space-y-3 break-words">
          <p className="text-sm text-muted">Transmis par {doc.sender} · {dateTimeFr(doc.sent_at)}</p>
          <h3 className="font-semibold">Lettre de transfert</h3><p className="whitespace-pre-wrap">{doc.letter}</p>
          <h3 className="font-semibold">Résumé médical</h3><p className="whitespace-pre-wrap">{doc.summary}</p>
        </div> : doc.origin && doc.status === "accepte" ?
          <form action={sendTransferDocument.bind(null, id, "dossier")} className="grid gap-3">
            <Field label="Lettre de transfert"><Textarea name="letter" required minLength={3} maxLength={8000} rows={5} /></Field>
            <Field label="Résumé médical"><Textarea name="summary" required minLength={3} maxLength={16000} rows={6} /></Field>
            <div><Submit>Transmettre le dossier au receveur</Submit></div>
          </form> : <p>Aucun dossier transmis.</p>}
      </Card>
      {doc.sent_at && <Card title="Pièces jointes">
        {index?.files.length ? <ul className="mb-3 space-y-2 break-words">
          {index.files.map(file => <li key={file.id}><a className="font-semibold text-primary" href={`/lits/transferts-externes/${id}/dossier/pieces/${file.id}`}>{file.filename}</a>
            <span className="ml-2 text-sm text-muted">{Math.ceil(file.size / 1024)} Kio</span></li>)}
        </ul> : <p className="mb-3">Aucune pièce jointe.</p>}
        {doc.origin && doc.status === "accepte" && (index?.files.length ?? 0) < 8 &&
          <form action={addTransferAttachment.bind(null, id)} className="grid gap-3">
            <Field label="Pièce jointe PDF" hint="2 Mio maximum par PDF, jusqu’à huit pièces.">
              <Input type="file" name="attachment" accept="application/pdf,.pdf" required />
            </Field>
            <div><Submit>Ajouter la pièce jointe</Submit></div>
          </form>}
      </Card>}
      <Card title="Compte rendu du receveur">
        {doc.reported_at ? <div className="space-y-2 break-words">
          <p className="text-sm text-muted">Retourné par {doc.reporter} · {dateTimeFr(doc.reported_at)}</p>
          <p className="whitespace-pre-wrap">{doc.report}</p>
          {index?.acknowledged_at ? <p className="text-sm text-muted">Lecture confirmée aux urgences par {index.acknowledged_by} · {dateTimeFr(index.acknowledged_at)}</p>
            : doc.origin && <form action={acknowledgeTransferReport.bind(null, id)} className="space-y-2">
              <p className="text-sm text-muted">Une relance interne est prévue si la lecture reste en attente après 24 heures.</p>
              <Submit>Confirmer la lecture du compte rendu</Submit>
            </form>}
        </div> : !doc.origin && doc.status === "recu" && doc.sent_at ?
          <form action={sendTransferDocument.bind(null, id, "compte_rendu")} className="grid gap-3">
            <Field label="Compte rendu après l’arrivée"><Textarea name="report" required minLength={3} maxLength={16000} rows={6} /></Field>
            <div><Submit>Retourner le compte rendu aux urgences</Submit></div>
          </form> : <p>Compte rendu en attente.</p>}
      </Card>
    </div>
  </>;
}
