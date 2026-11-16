import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { MODALITY } from "@/lib/labels";
import { saveExam } from "../actions";

export const metadata = { title: "Catalogue d'imagerie" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("imaging_exams").select("*").order("modality").order("name");
  const edit = (data ?? []).find((e) => e.id === sp.modifier);
  return (
    <>
      <PageHeader title="Catalogue d'imagerie" subtitle="Examens proposés, tarifs et consignes de préparation" actions={<LinkButton variant="secondary" href="/imagerie">← Imagerie</LinkButton>} />
      {sp.ok && <Notice tone="ok">Catalogue mis à jour.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Examen", "Modalité", "Tarif", ""]}>
            {(data ?? []).map((e) => (
              <tr key={e.id}>
                <Td>{e.name}{!e.active && <> <Badge>Inactif</Badge></>}{e.preparation && <div className="text-xs text-muted">{e.preparation}</div>}</Td>
                <Td>{MODALITY[e.modality]}</Td>
                <Td className="tabular-nums">{fcfa(e.price)}</Td>
                <Td><a className="text-primary" href={`?modifier=${e.id}`}>Modifier</a></Td>
              </tr>
            ))}
          </Table>
        </div>
        <Card title={edit ? "Modifier l'examen" : "Ajouter un examen"}>
          <form action={saveExam} className="flex flex-col gap-3" key={edit?.id ?? "new"}>
            {edit && <input type="hidden" name="id" value={edit.id} />}
            <Field label="Nom *"><Input name="name" required defaultValue={edit?.name} /></Field>
            <Field label="Modalité"><Select name="modality" defaultValue={edit?.modality ?? "radiographie"}>{Object.entries(MODALITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Région"><Input name="body_part" defaultValue={edit?.body_part ?? ""} /></Field>
            <Field label="Tarif (FCFA)"><Input name="price" type="number" min={0} defaultValue={edit?.price ?? 0} /></Field>
            <Field label="Préparation du patient"><Input name="preparation" defaultValue={edit?.preparation ?? ""} /></Field>
            <Field label="État"><Select name="active" defaultValue={edit?.active === false ? "0" : "1"}><option value="1">Proposé</option><option value="0">Retiré du catalogue</option></Select></Field>
            <Submit>Enregistrer</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
