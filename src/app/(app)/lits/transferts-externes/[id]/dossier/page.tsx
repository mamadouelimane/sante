import { notFound } from "next/navigation";
import { Card, Field, LinkButton, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateTimeFr } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { sendTransferDocument } from "./actions";

export const metadata = { title: "Dossier de transfert" };

export default async function Page({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>>;
}) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { id } = await params;
  const sp = await searchParams;
  const { data: doc, error } = await (await createClient()).rpc("read_er_transfer_documents", { p_transfer: id }).maybeSingle<{
    number: string; status: string; origin: boolean; letter: string | null; summary: string | null;
    sent_at: string | null; sender: string | null; report: string | null; reported_at: string | null; reporter: string | null;
  }>();
  if (error && error.code !== "22P02") throw new Error("Dossier de transfert indisponible.");
  if (!doc) notFound();

  return <>
    <PageHeader title={`Dossier du transfert ${doc.number}`}
      actions={<LinkButton variant="secondary" href={doc.origin ? `/lits/transferts-externes/${id}` : "/lits/transferts-externes/entrants"}>Retour au suivi</LinkButton>} />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">Transmission enregistrée.</Notice>}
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
      <Card title="Compte rendu du receveur">
        {doc.reported_at ? <div className="space-y-2 break-words">
          <p className="text-sm text-muted">Retourné par {doc.reporter} · {dateTimeFr(doc.reported_at)}</p>
          <p className="whitespace-pre-wrap">{doc.report}</p>
        </div> : !doc.origin && doc.status === "recu" && doc.sent_at ?
          <form action={sendTransferDocument.bind(null, id, "compte_rendu")} className="grid gap-3">
            <Field label="Compte rendu après l’arrivée"><Textarea name="report" required minLength={3} maxLength={16000} rows={6} /></Field>
            <div><Submit>Retourner le compte rendu aux urgences</Submit></div>
          </form> : <p>Compte rendu en attente.</p>}
      </Card>
    </div>
  </>;
}
