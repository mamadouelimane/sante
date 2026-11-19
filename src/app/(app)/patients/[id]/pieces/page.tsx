import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { ATTACH_CATEGORY, sizeFr } from "@/lib/attachments";
import { removeAttachment, uploadAttachments } from "./actions";

export const metadata = { title: "Pièces jointes" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "accueil", "labo", "imagerie"])) notFound();
  const supabase = await createClient();
  const [{ data: p }, { data: files }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, legacy_number").eq("id", id).maybeSingle(),
    supabase.from("patient_attachments").select("id, category, title, document_date, file_name, mime, size, uploaded_at, uploaded_by, by:profiles!patient_attachments_uploaded_by_fkey(full_name)").eq("patient_id", id).is("deleted_at", null).order("uploaded_at", { ascending: false }),
  ]);
  if (!p) notFound();
  type F = { id: string; category: string; title: string; document_date: string | null; file_name: string; mime: string; size: number; uploaded_at: string; uploaded_by: string | null; by: { full_name: string } | null };
  const list = (files ?? []) as unknown as F[];
  const groups = Object.keys(ATTACH_CATEGORY).filter((c) => list.some((f) => f.category === c));
  return (
    <>
      <PageHeader title="Pièces jointes" subtitle={`${fullName(p)} · ${p.file_number}${p.legacy_number ? ` · ancien dossier ${p.legacy_number}` : ""}`} actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>Dossier patient</Link>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "retire" ? "Pièce retirée du dossier (elle reste tracée)." : `${sp.ok} fichier(s) ajouté(s) au dossier.`}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="Ajouter des documents" className="mb-4">
        <form action={uploadAttachments.bind(null, id)} className="grid gap-3 sm:grid-cols-4">
          <Field label="Catégorie"><Select name="category" defaultValue="resultat_externe">{Object.entries(ATTACH_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Titre (facultatif)"><Input name="title" placeholder="Échographie abdominale — clinique X" /></Field>
          <Field label="Date du document"><Input type="date" name="document_date" /></Field>
          <Field label="Fichiers (PDF ou photos, 5 Mo max.)"><Input type="file" name="files" multiple accept="application/pdf,image/jpeg,image/png,image/webp" capture="environment" required /></Field>
          <p className="text-xs text-muted sm:col-span-3">Pour numériser un ancien dossier papier, choisissez « Ancien dossier papier numérisé » et sélectionnez toutes les pages : elles sont numérotées dans l&apos;ordre.</p>
          <div><Submit>Déposer</Submit></div>
        </form>
      </Card>
      {list.length === 0 ? <p className="text-sm text-muted">Aucune pièce jointe.</p> : groups.map((g) => (
        <Card key={g} title={ATTACH_CATEGORY[g]} className="mb-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {list.filter((f) => f.category === g).map((f) => (
              <div key={f.id} className="flex gap-3 rounded-lg border border-line p-3" data-piece={f.title}>
                <a href={`/api/pieces/${f.id}`} target="_blank" className="grid h-20 w-16 shrink-0 place-items-center overflow-hidden rounded bg-bg text-xs font-semibold text-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {f.mime.startsWith("image/") ? <img src={`/api/pieces/${f.id}`} alt="" className="h-full w-full object-cover" /> : "PDF"}
                </a>
                <div className="min-w-0 text-sm">
                  <a href={`/api/pieces/${f.id}`} target="_blank" className="font-semibold text-primary">{f.title}</a>
                  <div className="truncate text-xs text-muted">{f.file_name} · {sizeFr(f.size)}</div>
                  <div className="text-xs text-muted">{f.document_date ? `document du ${dateFr(f.document_date)} · ` : ""}déposé le {dateTimeFr(f.uploaded_at)} par {f.by?.full_name ?? "—"}</div>
                  {(f.uploaded_by === staff.id || can(staff, ["admin"])) && <form action={removeAttachment.bind(null, id, f.id)}><Submit variant="ghost" className="px-0 py-0.5 text-xs text-danger">Retirer</Submit></form>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}
      <Badge>{list.length} pièce(s)</Badge>
    </>
  );
}
