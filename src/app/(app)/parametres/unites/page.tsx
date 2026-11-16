import { Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { BED_STATUS } from "@/lib/labels";
import { deleteBed, saveWard } from "../actions";

export const metadata = { title: "Unités et lits" };
const KIND: Record<string, string> = { medecine: "Médecine", chirurgie: "Chirurgie", maternite: "Maternité", pediatrie: "Pédiatrie", reanimation: "Réanimation", urgences: "Urgences", autre: "Autre" };
const KindSelect = ({ value }: { value?: string }) => <Select name="kind" defaultValue={value ?? "medecine"}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: wards }, { data: beds }] = await Promise.all([
    supabase.from("wards").select("*").order("name"),
    supabase.from("beds").select("id, ward_id, number, status").order("number"),
  ]);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Unité", "Type", "Prix de journée", "Lits", ""]} empty="Aucune unité.">
          {(wards ?? []).map((w) => {
            const list = (beds ?? []).filter((b) => b.ward_id === w.id);
            return (
              <tr key={w.id} className={w.active ? "" : "opacity-50"}>
                <Td className="font-medium">{w.name}</Td>
                <Td>{KIND[w.kind]}</Td>
                <Td className="tabular-nums">{fcfa(w.daily_rate)}</Td>
                <Td>
                  <div className="flex max-w-80 flex-wrap gap-1">
                    {list.map((b) => (
                      <form key={b.id} action={deleteBed} className="inline">
                        <input type="hidden" name="id" value={b.id} />
                        <button title={`${BED_STATUS[b.status]?.label} — cliquer pour supprimer`} className="rounded border border-line px-1.5 text-xs hover:border-danger hover:text-danger">{b.number}</button>
                      </form>
                    ))}
                  </div>
                </Td>
                <Td>
                  <details>
                    <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                    <form action={saveWard} className="mt-2 flex flex-col gap-2">
                      <input type="hidden" name="id" value={w.id} />
                      <Input name="name" defaultValue={w.name} required />
                      <KindSelect value={w.kind} />
                      <Input name="daily_rate" type="number" min={0} defaultValue={w.daily_rate} />
                      <Input name="add_beds" type="number" min={0} max={60} placeholder="Lits à ajouter" />
                      <Input name="prefix" placeholder="Préfixe des lits (ex. M)" />
                      <Select name="active" defaultValue={w.active ? "1" : "0"}><option value="1">Active</option><option value="0">Fermée</option></Select>
                      <Submit className="py-1">OK</Submit>
                    </form>
                  </details>
                </Td>
              </tr>
            );
          })}
        </Table>
      </div>
      <Card title="Nouvelle unité" className="h-fit">
        <form action={saveWard} className="flex flex-col gap-3">
          <Field label="Nom"><Input name="name" required placeholder="Cardiologie" /></Field>
          <Field label="Type"><KindSelect /></Field>
          <Field label="Prix de journée (FCFA)"><Input name="daily_rate" type="number" min={0} defaultValue={10000} /></Field>
          <Field label="Nombre de lits"><Input name="add_beds" type="number" min={0} max={60} defaultValue={8} /></Field>
          <Field label="Préfixe des numéros de lit" hint="ex. K → K01, K02…"><Input name="prefix" maxLength={3} /></Field>
          <Submit>Créer l&apos;unité</Submit>
        </form>
      </Card>
    </div>
  );
}
