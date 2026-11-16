import { Card, Field, Input, Notice, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { paramsOf, paramsToText, range } from "@/lib/lab";
import { saveLabTest } from "../actions";

export const metadata = { title: "Examens de laboratoire" };
const HINT = "Une ligne par paramètre : Nom | unité | min | max | critique bas | critique haut. Ex. : Hémoglobine | g/dL | 12 | 16 | 7 | 20";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("lab_tests").select("*").order("name");
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Examen", "Paramètres (valeurs de référence)", "Prix", ""]} empty="Aucun examen au catalogue.">
          {(data ?? []).map((t) => (
            <tr key={t.id} className={t.active ? "" : "opacity-50"}>
              <Td className="font-medium">{t.name}</Td>
              <Td className="text-xs text-muted">{paramsOf(t.parameters).map((p) => `${p.name}${range(p) ? ` (${range(p)}${p.unit ? ` ${p.unit}` : ""})` : ""}`).join(" · ")}</Td>
              <Td className="tabular-nums">{fcfa(t.price)}</Td>
              <Td>
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                  <form action={saveLabTest} className="mt-2 flex w-72 flex-col gap-2">
                    <input type="hidden" name="id" value={t.id} />
                    <Input name="name" defaultValue={t.name} required />
                    <Input name="price" type="number" min={0} defaultValue={t.price} />
                    <Textarea name="parameters" defaultValue={paramsToText(t.parameters)} rows={5} />
                    <Select name="active" defaultValue={t.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select>
                    <Submit className="py-1">OK</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </div>
      <Card title="Nouvel examen" className="h-fit">
        <form action={saveLabTest} className="flex flex-col gap-3">
          <Field label="Nom"><Input name="name" required placeholder="Numération formule sanguine" /></Field>
          <Field label="Prix (FCFA)"><Input name="price" type="number" min={0} step={50} required /></Field>
          <Field label="Paramètres" hint={HINT}><Textarea name="parameters" rows={6} placeholder={"Hémoglobine | g/dL | 12 | 16\nPlaquettes | 10³/µL | 150 | 400"} /></Field>
          <Submit>Ajouter</Submit>
        </form>
      </Card>
    </div>
  );
}
