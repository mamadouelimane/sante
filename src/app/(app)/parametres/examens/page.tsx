import { Card, Field, Input, Notice, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { paramsOf, paramsToText, range } from "@/lib/lab";
import { loincByCode, suggestLoinc } from "@/lib/loinc";
import { acceptLoincSuggestions, saveLabTest } from "../actions";

export const metadata = { title: "Examens de laboratoire" };
const HINT = "Une ligne par paramètre : Nom | unité | min | max | critique bas | critique haut | code LOINC. Ex. : Hémoglobine | g/dL | 12 | 16 | 7 | 20 | 718-7";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("lab_tests").select("*").order("name");
  const all = (data ?? []).flatMap((t) => (Array.isArray(t.parameters) && t.parameters.length ? paramsOf(t.parameters) : []).map((p) => ({ t, p })));
  const coded = all.filter((x) => x.p.loinc).length;
  const proposable = all.filter((x) => !x.p.loinc && suggestLoinc(x.p.name, x.t.name)).length;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.loinc && <Notice tone="ok">{sp.loinc} code(s) LOINC appliqué(s). Vérifiez-les ci-dessous : ils accompagnent désormais les résultats transmis (FHIR, dossier patient partagé).</Notice>}
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-3 text-sm" data-codage-loinc>
          <span>Codage LOINC : <b>{coded}</b> paramètre(s) codé(s) sur {all.length}{all.length ? ` (${Math.round((100 * coded) / all.length)} %)` : ""}.</span>
          {proposable > 0 && <form action={acceptLoincSuggestions}><Submit variant="secondary" className="px-3 py-1" pendingText="…">Appliquer les {proposable} proposition(s)</Submit></form>}
        </div>
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Examen", "Paramètres (valeurs de référence)", "Prix", ""]} empty="Aucun examen au catalogue.">
          {(data ?? []).map((t) => (
            <tr key={t.id} className={t.active ? "" : "opacity-50"}>
              <Td className="font-medium">{t.name}</Td>
              <Td className="text-xs text-muted">{paramsOf(t.parameters).map((p, i) => {
                const sug = !p.loinc ? suggestLoinc(p.name, t.name) : null;
                return (
                  <span key={p.name}>{i > 0 && " · "}{p.name}{range(p) ? ` (${range(p)}${p.unit ? ` ${p.unit}` : ""})` : ""}
                    {p.loinc ? <span className="ml-1 font-mono text-primary" title={loincByCode(p.loinc)?.label ?? "code saisi"}>[{p.loinc}]</span>
                      : sug ? <span className="ml-1 font-mono text-warn" title={`Proposé : ${sug.label}`}>[{sug.code} ?]</span> : null}
                  </span>
                );
              })}</Td>
              <Td className="tabular-nums">{fcfa(t.price)}</Td>
              <Td>
                <details key={`${t.id}-${t.name}-${t.price}-${t.active}-${JSON.stringify(t.parameters)}`}>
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
