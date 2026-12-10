import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr } from "@/lib/format";
import { portalSession } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";
import { submitPreparation } from "./actions";

export const metadata = { title: "Préparer une admission", robots: { index: false } };

type Response = { identity_document_ready: boolean; coverage_document_ready: boolean; reviewed_at: string | null };
type Venue = { id: string; planned_on: string; response: Response | null };

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  const session = await portalSession();
  if (!session) redirect("/portail?erreur=session");
  const { erreur, ok } = await searchParams;
  const { data, error } = await createServiceClient().from("pre_admissions")
    .select("id, planned_on, response:preadmission_portal_responses(identity_document_ready,coverage_document_ready,reviewed_at)")
    .eq("clinic_id", session.clinic_id).eq("patient_id", session.patient_id)
    .in("status", ["prevue", "prete"]).order("planned_on");
  const venues = (data ?? []) as unknown as Venue[];
  return <>
    <PageHeader title="Préparer une admission" actions={<Link href="/portail/espace" className="text-primary underline">Mon dossier</Link>} />
    {erreur && <Notice tone="danger">La déclaration ne peut plus être mise à jour ou son enregistrement a échoué.</Notice>}
    {ok && <Notice tone="ok">Déclaration transmise à l’accueil.</Notice>}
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
    </Card>)}</div>
  </>;
}
