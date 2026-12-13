import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Card, Field, Input, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { cancelDocument } from "../../patients/dossier-actions";

export const metadata = { title: "Document médical" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: d } = await supabase.from("medical_documents")
    .select("*, patient:patients(id, first_name, last_name, file_number, sex, birth_date), clinic:clinics(name, address, phone)").eq("id", id).maybeSingle();
  if (!d) notFound();
  const p = d.patient as { id: string; first_name: string; last_name: string; file_number: string };
  const c = d.clinic as { name: string; address: string | null; phone: string | null };
  const h = await headers();
  const base = process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const url = `${base.replace(/\/$/, "")}/verifier/${d.verification_code}`;
  const qr = await qrSvg(url);
  const days = d.start_date && d.end_date ? Math.round((new Date(d.end_date).getTime() - new Date(d.start_date).getTime()) / 86_400_000) + 1 : null;

  return (
    <>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link className="text-sm text-primary" href={`/patients/${p.id}/documents`}>← Documents du patient</Link>
        <PrintButton label="Imprimer" />
      </div>
      {sp.ok === "1" && <Notice tone="ok">Document délivré. Imprimez-le : le QR code permet d&apos;en vérifier l&apos;authenticité.</Notice>}
      {sp.ok === "annule" && <Notice tone="warn">Document annulé.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      <article className="mx-auto max-w-3xl rounded-xl border border-line bg-white p-4 sm:p-8 print:border-0 print:p-0" data-document>
        <header className="flex flex-col items-start justify-between gap-3 border-b border-line pb-4 sm:flex-row print:flex-row">
          <div><div className="text-lg font-bold">{c.name}</div><div className="text-sm text-muted">{[c.address, c.phone].filter(Boolean).join(" · ")}</div></div>
          <div className="text-sm sm:text-right print:text-right"><div>N° {d.number}</div><div>{dateFr(d.issued_at)}</div></div>
        </header>
        {d.cancelled_at && <div className="my-4 rounded-lg border-2 border-danger p-3 text-center font-bold text-danger">DOCUMENT ANNULÉ le {dateTimeFr(d.cancelled_at)} — {d.cancel_reason}</div>}
        <h1 className="my-6 text-center text-xl font-bold uppercase tracking-wide">{d.title}</h1>
        {d.recipient && <p className="mb-4 text-sm">À l&apos;attention de : <b>{d.recipient}</b></p>}
        <div className="whitespace-pre-line leading-relaxed">{d.body}</div>
        {d.kind === "arret_travail" && <p className="mt-4 font-semibold">Arrêt de travail du {dateFr(d.start_date)} au {dateFr(d.end_date)} inclus, soit {days} jour(s).</p>}
        {d.kind === "certificat_lesions" && <p className="mt-4 font-semibold" data-itt>Incapacité totale de travail (ITT) : {days} jour(s), du {dateFr(d.start_date)} au {dateFr(d.end_date)} inclus, sauf complication.</p>}
        {d.kind === "attestation_hospitalisation" && <p className="mt-4 font-semibold">Hospitalisation du {dateFr(d.start_date)} au {dateFr(d.end_date)}, soit {days} jour(s).</p>}
        <footer className="mt-10 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end print:flex-row print:items-end">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-24 w-24 shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="min-w-0 wrap-anywhere text-xs text-muted">Vérifier l&apos;authenticité :<br /><span className="font-mono">{url}</span><br />Code : <b className="font-mono" data-code>{d.verification_code}</b></div>
          </div>
          <div className="text-sm sm:text-right print:text-right">Fait le {dateFr(d.issued_at)}<br /><b>{d.author_name}</b><div className="mt-10">Signature et cachet</div></div>
        </footer>
      </article>

      {!d.cancelled_at && can(staff, ["admin", "medecin"]) && (
        <Card title="Annuler ce document" className="mx-auto mt-6 max-w-3xl print:hidden">
          <form action={cancelDocument.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <Field label="Motif" className="flex-1"><Input name="reason" required minLength={4} placeholder="Erreur de dates : document refait" /></Field>
            <Submit variant="secondary">Annuler le document</Submit>
          </form>
        </Card>
      )}
    </>
  );
}
