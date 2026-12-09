import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { saveTreatment } from "./actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  const staff = await requireRole(["admin", "qualite", "technique", "direction"]);
  const sp = await searchParams;
  const db = await createClient();
  const [equipment, lots, removals, proofs] = await Promise.all([
    db.from("waste_incinerators").select("id, asset_code, location, authorization_reference, authorized_until").order("asset_code"),
    db.from("waste_productions").select("id, stream, recorded_at, weight_kg, departments(name)")
      .is("removal_id", null).in("stream", ["dasri", "piquants"]).order("recorded_at").limit(100),
    db.from("waste_removals").select("id, manifest_no, provider, total_kg").order("removed_at", { ascending: false }).limit(100),
    db.from("waste_treatment_proofs").select("removal_id, evidence_reference, treated_on"),
  ]);
  const verified = new Map((proofs.data ?? []).map((proof) => [proof.removal_id, proof]));
  const machines = equipment.data ?? [];
  const writable = can(staff, ["admin", "qualite"]);
  return <>
    <PageHeader title="Traitement des déchets" actions={<Link href="/hygiene/dechets" className="text-primary">Production et enlèvements</Link>} />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">Enregistrement effectué.</Notice>}
    {[equipment, lots, removals, proofs].some((result) => result.error) && <Notice tone="danger">Une partie du registre est indisponible.</Notice>}
    <div className="grid gap-5">
      <Card title="Registre des incinérateurs">
        <Table head={["Code", "Emplacement", "Autorisation", "Échéance"]} empty="Aucun incinérateur enregistré.">
          {machines.map((machine) => <tr key={machine.id}><Td>{machine.asset_code}</Td><Td>{machine.location}</Td><Td>{machine.authorization_reference}</Td><Td>{machine.authorized_until}</Td></tr>)}
        </Table>
        {writable && <form action={saveTreatment} className="mt-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="operation" value="equipment" />
          <Field label="Code équipement"><Input name="code" required /></Field>
          <Field label="Emplacement"><Input name="location" required /></Field>
          <Field label="Référence de l’autorisation"><Input name="authorization" required /></Field>
          <Field label="Date de fin"><Input name="date" type="date" required /></Field>
          <Submit>Enregistrer l’incinérateur</Submit>
        </form>}
      </Card>
      {writable && machines.length > 0 && <Card title="Enregistrer un traitement sur site">
        <form action={saveTreatment} className="grid gap-3">
          <input type="hidden" name="operation" value="internal" />
          <Field label="Incinérateur"><Select name="incinerator" required>{machines.map((machine) => <option key={machine.id} value={machine.id}>{machine.asset_code}</option>)}</Select></Field>
          <fieldset>
            <legend>Lots en attente · les 100 plus anciens</legend>
            {(lots.data ?? []).map((lot) => <label key={lot.id} className="block py-1 text-sm">
              <input className="mr-2" type="checkbox" name="lot" value={lot.id} />
              {lot.recorded_at.slice(0, 10)} · {lot.stream} · {lot.weight_kg} kg · {lot.id}
            </label>)}
          </fieldset>
          <Field label="Bordereau"><Input name="manifest" required /></Field>
          <Field label="Référence du justificatif"><Input name="evidence" required /></Field>
          <Field label="Date de traitement"><Input name="date" type="date" required /></Field>
          <Submit>Enregistrer le traitement</Submit>
        </form>
      </Card>}
      <Card title="Preuves de traitement · 100 derniers bordereaux">
        <Table head={["Bordereau", "Opérateur", "Poids", "Justificatif"]} empty="Aucun bordereau.">
          {(removals.data ?? []).map((row) => {
            const proof = verified.get(row.id);
            return <tr key={row.id}><Td>{row.manifest_no}</Td><Td>{row.provider}</Td><Td>{row.total_kg} kg</Td><Td>
              {proof ? `${proof.evidence_reference} · ${proof.treated_on}` : writable && !proofs.error ?
                <form action={saveTreatment} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="operation" value="external" />
                  <input type="hidden" name="removal" value={row.id} />
                  <Field label="Référence"><Input name="evidence" required /></Field>
                  <Field label="Date"><Input name="date" type="date" required /></Field>
                  <Submit variant="secondary">Confirmer</Submit>
                </form> : "En attente"}
            </Td></tr>;
          })}
        </Table>
      </Card>
    </div>
  </>;
}
