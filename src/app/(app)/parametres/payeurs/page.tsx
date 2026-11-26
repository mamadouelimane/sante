import Link from "next/link";
import { Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { PAYER_KIND } from "@/lib/labels";
import { savePayer } from "../actions";

export const metadata = { title: "Organismes payeurs" };

function KindSelect({ value }: { value?: string }) {
  return <Select name="kind" defaultValue={value ?? "csu"}>{Object.entries(PAYER_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: pats }] = await Promise.all([
    supabase.from("payers").select("*").order("name"),
    supabase.from("patients").select("payer_id").not("payer_id", "is", null),
  ]);
  const n = new Map<string, number>();
  for (const p of pats ?? []) n.set(p.payer_id!, (n.get(p.payer_id!) ?? 0) + 1);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Organisme", "Type", "Taux", "Plafond annuel", "Délai de paiement", "Patients", ""]} empty="Aucun organisme.">
          {(data ?? []).map((p) => (
            <tr key={p.id} className={p.active ? "" : "opacity-50"}>
              <Td className="font-medium"><Link className="text-primary" href={`/parametres/payeurs/${p.id}`} data-convention={p.name}>{p.name}</Link>{p.voucher_required && <div className="text-xs text-muted">Bon de prise en charge exigé</div>}</Td>
              <Td>{PAYER_KIND[p.kind]}</Td>
              <Td className="tabular-nums">{p.rate} %</Td>
              <Td className="tabular-nums">{p.annual_ceiling ? `${p.annual_ceiling.toLocaleString("fr-FR")} F` : "—"}</Td>
              <Td className="tabular-nums">{p.delay_days} j</Td>
              <Td className="tabular-nums">{n.get(p.id) ?? 0}</Td>
              <Td>
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                  <form action={savePayer} className="mt-2 flex flex-col gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <Input name="name" defaultValue={p.name} required />
                    <KindSelect value={p.kind} />
                    <Input name="rate" type="number" min={0} max={100} defaultValue={p.rate} />
                    <Input name="delay_days" type="number" min={0} defaultValue={p.delay_days} />
                    <Input name="annual_ceiling" type="number" min={0} defaultValue={p.annual_ceiling ?? ""} placeholder="Plafond annuel (F CFA)" />
                    <Select name="voucher_required" defaultValue={p.voucher_required ? "1" : "0"}><option value="0">Bon non exigé</option><option value="1">Bon de prise en charge exigé</option></Select>
                    <Select name="active" defaultValue={p.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select>
                    <Submit className="py-1">OK</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </div>
      <Card title="Nouvel organisme" className="h-fit">
        <form action={savePayer} className="flex flex-col gap-3">
          <Field label="Nom"><Input name="name" required placeholder="Mutuelle de Pikine" /></Field>
          <Field label="Type"><KindSelect /></Field>
          <Field label="Taux de prise en charge (%)"><Input name="rate" type="number" min={0} max={100} defaultValue={80} /></Field>
          <Field label="Délai de paiement contractuel (jours)"><Input name="delay_days" type="number" min={0} defaultValue={60} /></Field>
          <Field label="Plafond annuel par bénéficiaire (F CFA, facultatif)"><Input name="annual_ceiling" type="number" min={0} /></Field>
          <Field label="Bon de prise en charge"><Select name="voucher_required" defaultValue="0"><option value="0">Non exigé</option><option value="1">Exigé avant facturation (IPM)</option></Select></Field>
          <Submit>Ajouter</Submit>
        </form>
      </Card>
    </div>
  );
}
