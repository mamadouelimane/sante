import { Input, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { dateFr } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { BILLING } from "@/lib/types";
import { billStay } from "../actions";

export const metadata = { title: "Facturation des séjours" };

type Stay = {
  id: string;
  number: number;
  patient_name: string;
  file_number: string;
  ward_name: string;
  admitted_at: string;
  discharged_at: string | null;
};

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; erreur?: string }> }) {
  await requireRole(BILLING);
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 120);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("stay_billing_cases", { p_query: query });
  const stays = (data ?? []) as Stay[];

  return (
    <>
      <PageHeader title="Facturation des séjours"
        actions={<LinkButton variant="secondary" href="/factures">Retour aux factures</LinkButton>} />
      {(params.erreur || error) && <Notice tone="danger">{params.erreur ?? error?.message}</Notice>}
      <form role="search" className="mb-5 flex flex-wrap gap-2">
        <Input name="q" aria-label="Rechercher un séjour" defaultValue={query} maxLength={120}
          placeholder="Patient, n° de dossier ou de séjour" className="flex-1 basis-48" />
        <Submit variant="secondary">Rechercher</Submit>
      </form>
      <Table head={["Séjour", "Patient", "Unité", "Entrée", "Sortie", ""]} empty="Aucun séjour trouvé.">
        {stays.map((stay) => (
          <tr key={stay.id} data-stay-billing={stay.id}>
            <Td>N° {stay.number}</Td>
            <Td>{stay.patient_name}<span className="block text-xs text-muted">{stay.file_number}</span></Td>
            <Td>{stay.ward_name}</Td>
            <Td>{dateFr(stay.admitted_at)}</Td>
            <Td>{stay.discharged_at ? dateFr(stay.discharged_at) : "En cours"}</Td>
            <Td><form action={billStay.bind(null, stay.id, query)}><Submit>Facturer le séjour</Submit></form></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
