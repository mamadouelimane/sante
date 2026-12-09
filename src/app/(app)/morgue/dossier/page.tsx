import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { updateDossier } from "./actions";

const kinds = { prelevement: "Prélèvement et remise", effet: "Effet personnel", transfert: "Transfert", requisition: "Réquisition", levee: "Levée d’obstacle" };

export default async function Page({ searchParams }: { searchParams: Promise<{ sejour?: string; erreur?: string; ok?: string }> }) {
  const staff = await requireRole(["admin", "medecin"]);
  const sp = await searchParams;
  if (!sp.sejour) notFound();
  const db = await createClient();
  const [stay, register] = await Promise.all([
    db.from("mortuary_stays").select("id, drawer, released_at").eq("id", sp.sejour).maybeSingle(),
    db.from("mortuary_register").select("id, kind, reference, details, recorded_at, recorded_by, mortuary_register_receipts(received_by,received_at)")
      .eq("stay_id", sp.sejour).order("recorded_at", { ascending: false }),
  ]);
  if (!stay.data) notFound();
  const action = updateDossier.bind(null, stay.data.id);
  const rows = (register.data ?? []) as unknown as {
    id: string; kind: string; reference: string; details: string; recorded_at: string; recorded_by: string;
    mortuary_register_receipts: { received_by: string; received_at: string } | null;
  }[];
  return <>
    <PageHeader title="Dossier de morgue" subtitle={`Casier ${stay.data.drawer}`}
      actions={<Link className="text-primary" href="/morgue">Retour à la morgue</Link>} />
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {sp.ok && <Notice tone="ok">Enregistrement effectué.</Notice>}
    {register.error && <Notice tone="danger">Registre indisponible.</Notice>}
    <Table head={["Entrée", "Référence et contenu", "Validation"]} empty="Aucune entrée dans le dossier.">
      {rows.map((row) => <tr key={row.id}>
        <Td>{row.kind === "rapport" ? "Rapport archivé" : kinds[row.kind as keyof typeof kinds]}<div>{row.recorded_at}</div></Td>
        <Td>{row.reference}<details><summary>Consulter le contenu</summary><p className="whitespace-pre-wrap">{row.details}</p></details></Td>
        <Td>{row.kind === "rapport" ? `Signataire ${row.recorded_by}` : row.mortuary_register_receipts ?
          `Confirmé le ${row.mortuary_register_receipts.received_at}` : row.recorded_by !== staff.id ?
            <form action={action}><input type="hidden" name="record" value={row.id} /><Submit variant="secondary">Confirmer</Submit></form> : "Confirmation attendue"}</Td>
      </tr>)}
    </Table>
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      {!stay.data.released_at && <Card title="Consigner une pièce ou un mouvement">
        <form action={action} className="grid gap-3">
          <Field label="Type"><Select name="kind">{Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</Select></Field>
          <Field label="Référence"><Input name="reference" required minLength={3} maxLength={180} /></Field>
          <Field label="Identification, origine, destination ou contenu de la pièce"><Textarea name="details" required minLength={3} maxLength={12000} /></Field>
          <Submit>Enregistrer</Submit>
        </form>
      </Card>}
      <Card title="Signer et archiver un rapport">
        <form action={action} className="grid gap-3">
          <input type="hidden" name="kind" value="rapport" />
          <Field label="Référence du rapport"><Input name="reference" required minLength={3} maxLength={180} /></Field>
          <Field label="Compte rendu"><Textarea name="details" required minLength={3} maxLength={12000} /></Field>
          <Field label="Mot de passe du signataire"><Input name="password" type="password" required autoComplete="current-password" /></Field>
          <Submit>Signer et archiver</Submit>
        </form>
      </Card>
    </div>
  </>;
}
