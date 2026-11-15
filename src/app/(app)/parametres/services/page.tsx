import { Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { saveService } from "../actions";

export const metadata = { title: "Services" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: deps }] = await Promise.all([
    supabase.from("services").select("*, department:departments(name)").order("name"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
  ]);
  const DepSelect = ({ value }: { value?: string | null }) => (
    <Select name="department_id" defaultValue={value ?? ""}><option value="">— Aucun —</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Service / acte", "Département", "Prix", "Statut", ""]} empty="Aucun service. Ajoutez vos actes et leurs tarifs.">
          {(data ?? []).map((s) => (
            <tr key={s.id}>
              <Td className="font-medium">{s.name}</Td>
              <Td className="text-muted">{(s.department as { name: string } | null)?.name ?? "—"}</Td>
              <Td className="tabular-nums">{fcfa(s.price)}</Td>
              <Td>{s.active ? "Actif" : "Inactif"}</Td>
              <Td>
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                  <form action={saveService} className="mt-2 flex flex-col gap-2">
                    <input type="hidden" name="id" value={s.id} />
                    <Input name="name" defaultValue={s.name} required />
                    <Input name="price" type="number" min={0} defaultValue={s.price} />
                    <DepSelect value={s.department_id} />
                    <Select name="active" defaultValue={s.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select>
                    <Submit className="py-1">OK</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </div>
      <Card title="Nouveau service" className="h-fit">
        <form action={saveService} className="flex flex-col gap-3">
          <Field label="Nom"><Input name="name" required placeholder="Pansement simple" /></Field>
          <Field label="Prix (FCFA)"><Input name="price" type="number" min={0} step={50} required /></Field>
          <Field label="Département"><DepSelect /></Field>
          <Submit>Ajouter</Submit>
        </form>
      </Card>
    </div>
  );
}
