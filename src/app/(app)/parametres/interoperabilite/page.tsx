import { Badge, Card, Field, Input, LinkButton, Notice, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { INDICATORS } from "@/lib/dhis2";
import { createApiKey, revokeApiKey, saveDhis2 } from "../actions";

export const metadata = { title: "Interopérabilité" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const [{ data: keys }, { data: maps }, { data: clinic }] = await Promise.all([
    supabase.from("api_clients").select("id, name, key_prefix, active, last_used_at, created_at").order("created_at", { ascending: false }),
    supabase.from("dhis2_mappings").select("indicator, data_element, category_option_combo"),
    supabase.from("clinics").select("dhis2_org_unit, facility_code").eq("id", staff.clinic_id).single(),
  ]);
  const map = new Map((maps ?? []).map((m) => [m.indicator, m]));
  const month = new Date(Date.now() - 15 * 86_400_000).toISOString().slice(0, 7);
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.cle && (
        <Notice tone="warn">
          <b>Clé créée — copiez-la maintenant, elle ne sera plus affichée :</b>
          <code data-api-key className="mt-2 block break-all rounded bg-white p-2 font-mono text-sm">{sp.cle}</code>
        </Notice>
      )}
      <Card title="Serveur FHIR R4 (dossier patient partagé, autres structures)">
        <p className="mb-3 text-sm text-muted">
          Adresse : <code className="font-mono">/api/fhir</code> · ressources Patient (et résumé international IPS : <code className="font-mono">Patient/&#123;id&#125;/$summary</code>), Encounter, Observation (constantes et résultats de laboratoire en LOINC), MedicationRequest (ATC), Condition (CIM-10), Immunization, AllergyIntolerance ;
          registres : Organization (établissement et partenaires), Location (unités et lits libres), Practitioner (professionnels inscrits à l&apos;Ordre).
          Lecture seule, une clé par système appelant, chaque accès inscrit au journal ; le refus de partage du patient est respecté.
        </p>
        <Table head={["Système", "Clé", "Dernière utilisation", "Statut", ""]} empty="Aucune clé.">
          {(keys ?? []).map((k) => (
            <tr key={k.id}>
              <Td className="font-medium">{k.name}</Td><Td className="font-mono text-xs">{k.key_prefix}…</Td>
              <Td>{k.last_used_at ? dateTimeFr(k.last_used_at) : "Jamais"}</Td>
              <Td>{k.active ? <Badge tone="ok">Active</Badge> : <Badge>Révoquée</Badge>}</Td>
              <Td>{k.active && <form action={revokeApiKey.bind(null, k.id)}><Submit variant="ghost" className="px-2 py-1 text-xs">Révoquer</Submit></form>}</Td>
            </tr>
          ))}
        </Table>
        <form action={createApiKey} className="mt-4 flex items-end gap-3">
          <Field label="Nouveau système autorisé" className="flex-1"><Input name="name" placeholder="Dossier patient partagé (ministère)" required /></Field>
          <Submit>Créer une clé</Submit>
        </form>
      </Card>
      <Card title="Rapport mensuel DHIS2 (entrepôt national EDS-SN)">
        <div className="mb-4 flex flex-wrap gap-2">
          <LinkButton prefetch={false} variant="secondary" href={`/rapports/dhis2?mois=${month}`}>Télécharger {month} (JSON DHIS2)</LinkButton>
          <LinkButton prefetch={false} variant="secondary" href={`/rapports/dhis2?mois=${month}&format=csv`}>Télécharger {month} (CSV)</LinkButton>
        </div>
        <form action={saveDhis2} className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Code de l'unité d'organisation DHIS2 (orgUnit)"><Input name="org_unit" defaultValue={clinic?.dhis2_org_unit ?? ""} placeholder="ex. Ab12CdEfGhI" /></Field>
            <Field label="Code de l'établissement (carte sanitaire)"><Input name="facility_code" defaultValue={clinic?.facility_code ?? ""} /></Field>
          </div>
          <Table head={["Indicateur", "Élément de données DHIS2 (UID)", "Combinaison de catégories (facultatif)"]}>
            {INDICATORS.map((i) => (
              <tr key={i.key}>
                <Td>{i.label}</Td>
                <Td><Input name={`de_${i.key}`} defaultValue={map.get(i.key)?.data_element ?? ""} /></Td>
                <Td><Input name={`coc_${i.key}`} defaultValue={map.get(i.key)?.category_option_combo ?? ""} /></Td>
              </tr>
            ))}
          </Table>
          <div><Submit>Enregistrer la correspondance</Submit></div>
        </form>
      </Card>
    </div>
  );
}
