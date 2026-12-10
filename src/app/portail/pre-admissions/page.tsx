import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr } from "@/lib/format";
import { portalSession } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";
import { submitPreparation, uploadPreparationDocument } from "./actions";

export const metadata = { title: "Préparer une admission", robots: { index: false } };

type Response = { identity_document_ready: boolean; coverage_document_ready: boolean; reviewed_at: string | null };
type Venue = { id: string; planned_on: string; response: Response | null; documents: { kind: string }[] };
const DOCUMENTS = [["identity", "Pièce d’identité"], ["coverage", "Justificatif de prise en charge"]] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const { erreur, ok } = await searchParams;
  const { data, error } = await createServiceClient().from("pre_admissions")
    .select("id, planned_on, response:preadmission_portal_responses(identity_document_ready,coverage_document_ready,reviewed_at), documents:preadmission_portal_documents(kind)")
    .eq("clinic_id", session.clinic_id).eq("patient_id", session.patient_id)
    .in("status", ["prevue", "prete"]).order("planned_on");
  const venues = (data ?? []) as unknown as Venue[];
  return <>
    <PageHeader title="Préparer une admission" actions={<Link href="/portail/espace" className="text-primary underline">Mon dossier</Link>} />
    {erreur && <Notice tone="danger">{erreur === "fichier" ? "Choisissez un PDF, JPEG ou PNG de 2 Mo maximum."
      : erreur === "depot" ? "Le dépôt a échoué. Vérifiez si cette pièce a déjà été déposée ou examinée."
        : "La déclaration ne peut plus être mise à jour ou son enregistrement a échoué."}</Notice>}
    {ok && <Notice tone="ok">{ok === "depot" ? "Justificatif déposé." : "Déclaration transmise à l’accueil."}</Notice>}
    {error ? <Notice tone="danger">Les venues programmées sont indisponibles.</Notice>
      : !venues.length && <Notice>Aucune venue à préparer.</Notice>}
    <div className="grid gap-4">{venues.map((venue) => <Card key={venue.id} title={dateFr(venue.planned_on)}>
      {venue.response?.reviewed_at ? <p>Votre déclaration a été examinée. Apportez vos justificatifs lors de votre venue.</p>
        : <form action={submitPreparation.bind(null, venue.id)} className="grid gap-3">
          <p>Indiquez les pièces que vous pourrez présenter au guichet.</p>
          <label><input type="checkbox" name="identity" defaultChecked={venue.response?.identity_document_ready} /> Pièce d’identité</label>
          <label><input type="checkbox" name="coverage" defaultChecked={venue.response?.coverage_document_ready} /> Justificatif de prise en charge</label>
          <div><Submit>Transmettre ma déclaration</Submit></div>
        </form>}
      <div className="mt-4 space-y-3">
        {DOCUMENTS.map(([kind, label]) => venue.documents.some((doc) => doc.kind === kind)
          ? <p key={kind} className="text-sm">{label} déposée.</p>
          : !venue.response?.reviewed_at && <form key={kind} action={uploadPreparationDocument.bind(null, venue.id)} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="kind" value={kind} />
            <Field label={label} hint="PDF, JPEG ou PNG, 2 Mo maximum"><Input name="file" type="file" accept="application/pdf,image/jpeg,image/png" required /></Field>
            <Submit variant="secondary">Déposer</Submit>
          </form>)}
      </div>
    </Card>)}</div>
  </>;
}
