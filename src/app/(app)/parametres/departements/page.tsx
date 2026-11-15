import { Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { saveDepartment } from "../actions";

export const metadata = { title: "Départements" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("departments").select("*").order("name");
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Département / spécialité", "Description", "Statut", ""]} empty="Aucun département.">
          {(data ?? []).map((d) => (
            <tr key={d.id}>
              <Td className="font-medium">{d.name}</Td><Td className="text-muted">{d.description ?? "—"}</Td><Td>{d.active ? "Actif" : "Inactif"}</Td>
              <Td>
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                  <form action={saveDepartment} className="mt-2 flex flex-col gap-2">
                    <input type="hidden" name="id" value={d.id} />
                    <Input name="name" defaultValue={d.name} required />
                    <Input name="description" defaultValue={d.description ?? ""} placeholder="Description" />
                    <Select name="active" defaultValue={d.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select>
                    <Submit className="py-1">OK</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </div>
      <Card title="Nouveau département" className="h-fit">
        <form action={saveDepartment} className="flex flex-col gap-3">
          <Field label="Nom"><Input name="name" required placeholder="Pédiatrie" /></Field>
          <Field label="Description"><Input name="description" /></Field>
          <Submit>Ajouter</Submit>
        </form>
      </Card>
    </div>
  );
}
