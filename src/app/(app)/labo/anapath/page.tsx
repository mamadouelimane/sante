import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { createPathology } from "../actions";
import { PATH_STATUS } from "@/lib/lab-quality";

export const metadata = { title: "Anatomie pathologique" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo", "medecin"]);
  const sp = await searchParams;
  const { data } = await (await createClient()).from("pathology_cases").select("id, number, specimen_type, site, received_at, status, malignant, patient:patients(first_name, last_name, file_number)").order("received_at", { ascending: false }).limit(200);
  return (
    <>
      <PageHeader title="Anatomie pathologique" subtitle="Biopsies, pièces opératoires et cytologies : macroscopie, blocs et lames, lecture, double lecture des cancers, compte rendu codé" actions={<LinkButton variant="secondary" href="/labo">Laboratoire</LinkButton>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <Table head={["N°", "Patient", "Prélèvement", "Reçu", "État"]} empty="Aucun dossier.">
            {((data ?? []) as unknown as { id: string; number: string; specimen_type: string; site: string; received_at: string; status: string; malignant: boolean | null; patient: { first_name: string; last_name: string; file_number: string } | null }[]).map((c) => (
              <tr key={c.id} data-acp={c.number}><Td><Link className="font-semibold text-primary" href={`/labo/anapath/${c.id}`}>{c.number}</Link></Td><Td className="text-sm">{c.patient ? fullName(c.patient) : "—"}<div className="text-xs text-muted">{c.patient?.file_number}</div></Td>
                <Td className="text-sm">{c.specimen_type.replace("_", " ")} · {c.site}</Td><Td className="text-sm">{dateTimeFr(c.received_at)}</Td><Td><Badge tone={PATH_STATUS[c.status].tone}>{PATH_STATUS[c.status].label}</Badge>{c.malignant && <> <Badge tone="danger">Malin</Badge></>}</Td></tr>))}
          </Table>
        </Card>
        <Card title="Enregistrer un prélèvement">
          <form action={createPathology} className="flex flex-col gap-2" data-acp-form>
            <Field label="N° de dossier du patient"><Input name="patient_file" required placeholder="P26-00012" /></Field>
            <Field label="Type"><Select name="specimen_type" defaultValue="biopsie"><option value="biopsie">Biopsie</option><option value="piece_operatoire">Pièce opératoire</option><option value="cytologie">Cytologie</option><option value="frottis">Frottis cervico-vaginal</option><option value="autre">Autre</option></Select></Field>
            <Field label="Site"><Input name="site" required placeholder="Sein gauche, quadrant supéro-externe" /></Field>
            <Field label="Renseignements cliniques"><Textarea name="clinical_info" rows={2} /></Field>
            <Submit>Enregistrer</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
