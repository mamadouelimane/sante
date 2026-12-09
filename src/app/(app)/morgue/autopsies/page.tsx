import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { saveAutopsy } from "./actions";

export const metadata = { title: "Registre des autopsies" };

export default async function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; ok?: string }> }) {
  await requireRole(["admin", "medecin"]);
  const sp = await searchParams;
  const db = await createClient();
  const [cases, stays] = await Promise.all([
    db.from("mortuary_autopsies").select("id, stay_id, kind, authorization_ref, planned_on, outcome, report_ref").order("planned_on", { ascending: false }).limit(100),
    db.from("mortuary_stays").select("id, drawer, external_name, patients(first_name,last_name)").is("released_at", null).order("drawer"),
  ]);
  const openStays = (stays.data ?? []) as unknown as { id: string; drawer: string; external_name: string | null; patients: { first_name: string; last_name: string } | null }[];
  const label = (stay: typeof openStays[number]) =>
    `${stay.drawer} · ${stay.patients ? `${stay.patients.first_name} ${stay.patients.last_name}` : stay.external_name ?? stay.id}`;
  return <>
    <PageHeader title="Registre des autopsies" actions={<Link href="/morgue" className="text-primary">Retour à la morgue</Link>} />
    {sp.ok && <Notice tone="ok">Dossier enregistré.</Notice>}
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {(cases.error || stays.error) && <Notice tone="danger">Chargement incomplet du registre.</Notice>}
    <Card title="Ouvrir un dossier" className="mb-5">
      <form action={saveAutopsy} className="flex flex-wrap items-end gap-3">
        <Field label="Séjour en morgue"><Select name="stay" required><option value="">Choisir un séjour</option>
          {openStays.map((stay) => <option key={stay.id} value={stay.id}>{label(stay)}</option>)}</Select></Field>
        <Field label="Type"><Select name="kind"><option value="clinique">Clinique</option><option value="medico_legale">Médico-légale</option></Select></Field>
        <Field label="Référence de l’autorisation"><Input name="authorization" required minLength={3} maxLength={180} /></Field>
        <Field label="Date prévue"><Input name="date" type="date" required /></Field>
        <Submit>Ouvrir</Submit>
      </form>
    </Card>
    <Table head={["Séjour", "Type", "Autorisation", "Date prévue", "Suivi"]} empty="Aucun dossier enregistré.">
      {(cases.data ?? []).map((row) => {
        const stay = openStays.find((item) => item.id === row.stay_id);
        return <tr key={row.id}>
          <Td><Link className="text-primary underline" href={`/morgue/dossier?sejour=${row.stay_id}`}>{stay ? label(stay) : row.stay_id}</Link></Td><Td>{row.kind === "clinique" ? "Clinique" : "Médico-légale"}</Td>
          <Td>{row.authorization_ref}</Td><Td>{row.planned_on}</Td>
          <Td>{row.outcome ? `${row.outcome === "realisee" ? "Réalisée" : "Annulée"} · ${row.report_ref}` :
            <form action={saveAutopsy} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="stay" value={row.stay_id} />
              <Field label="Issue"><Select name="outcome"><option value="realisee">Réalisée</option><option value="annulee">Annulée</option></Select></Field>
              <Field label="Référence du rapport ou motif"><Input name="reference" required minLength={3} maxLength={180} /></Field>
              <Submit variant="secondary">Clôturer</Submit>
            </form>}</Td>
        </tr>;
      })}
    </Table>
  </>;
}
