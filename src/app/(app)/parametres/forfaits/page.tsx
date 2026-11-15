import { Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { savePackage } from "../actions";

export const metadata = { title: "Forfaits" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: services }] = await Promise.all([
    supabase.from("packages").select("*, items:package_services(service:services(id, name, price))").order("name"),
    supabase.from("services").select("id, name, price").eq("active", true).order("name"),
  ]);
  type Pk = { id: string; name: string; price: number; active: boolean; items: { service: { id: string; name: string; price: number } }[] };
  const Checks = ({ selected = [] as string[] }) => (
    <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-lg border border-line p-2">
      {(services ?? []).length === 0 && <span className="text-xs text-muted">Créez d&apos;abord des services.</span>}
      {(services ?? []).map((s) => (
        <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="services" value={s.id} defaultChecked={selected.includes(s.id)} className="accent-[var(--color-primary)]" />{s.name} <span className="text-xs text-muted">({fcfa(s.price)})</span></label>
      ))}
    </div>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Forfait", "Contenu", "Valeur séparée", "Prix forfait", ""]} empty="Aucun forfait. Ex. : « Accouchement simple », « Bilan prénatal ».">
          {((data ?? []) as Pk[]).map((p) => {
            const sum = p.items.reduce((s, i) => s + i.service.price, 0);
            return (
              <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                <Td className="font-medium">{p.name}</Td>
                <Td className="text-muted">{p.items.map((i) => i.service.name).join(", ") || "—"}</Td>
                <Td className="tabular-nums text-muted">{fcfa(sum)}</Td>
                <Td className="tabular-nums font-semibold">{fcfa(p.price)}</Td>
                <Td>
                  <details>
                    <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                    <form action={savePackage} className="mt-2 flex w-64 flex-col gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <Input name="name" defaultValue={p.name} required />
                      <Input name="price" type="number" min={0} defaultValue={p.price} />
                      <Checks selected={p.items.map((i) => i.service.id)} />
                      <Select name="active" defaultValue={p.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select>
                      <Submit className="py-1">OK</Submit>
                    </form>
                  </details>
                </Td>
              </tr>
            );
          })}
        </Table>
      </div>
      <Card title="Nouveau forfait" className="h-fit">
        <form action={savePackage} className="flex flex-col gap-3">
          <Field label="Nom"><Input name="name" required placeholder="Bilan prénatal" /></Field>
          <Field label="Prix du forfait (FCFA)"><Input name="price" type="number" min={0} step={50} required /></Field>
          <Field label="Services inclus"><Checks /></Field>
          <Submit>Ajouter</Submit>
        </form>
      </Card>
    </div>
  );
}
