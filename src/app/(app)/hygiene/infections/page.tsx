import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { HAI } from "@/lib/ipc";
import { declareHai } from "../ipc-actions";

export const metadata = { title: "Infections associées aux soins" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "qualite", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: cases }, { data: adms }] = await Promise.all([
    supabase.from("hai_cases").select("*, patient:patients(first_name, last_name, file_number)").order("onset_on", { ascending: false }).limit(100),
    sp.sejour ? supabase.from("invasive_devices").select("id, kind, site, inserted_at, removed_at").eq("admission_id", sp.sejour).order("inserted_at") : Promise.resolve({ data: [] }),
  ]);
  return (
    <>
      <PageHeader title="Infections associées aux soins" subtitle="Déclaration selon les définitions de surveillance (critère des 48 h, dispositif en place depuis plus de 2 jours)" actions={<LinkButton variant="secondary" href="/hygiene/precautions">Prévention des infections</LinkButton>} />
      {sp.ok && <Notice tone="ok">Infection déclarée : l&apos;équipe d&apos;hygiène est prévenue.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {can(staff, ["admin", "medecin", "qualite"]) && (
        <Card title="Déclarer une infection" className="mb-6">
          <form className="mb-3 flex items-end gap-2"><Field label="Identifiant du séjour"><Input name="sejour" defaultValue={sp.sejour ?? ""} className="w-96" /></Field><button className="h-10 rounded-[10px] border border-line-strong px-3 text-sm font-semibold">Charger les dispositifs</button></form>
          {sp.sejour && (
            <form action={declareHai} className="grid gap-3 sm:grid-cols-3" data-hai-form>
              <input type="hidden" name="admission_id" value={sp.sejour} />
              <Field label="Type"><Select name="kind">{Object.entries(HAI).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Début des signes"><Input type="date" name="onset" /></Field>
              <Field label="Micro-organisme"><Input name="organism" /></Field>
              <Field label="Dispositif en cause"><Select name="device_id" defaultValue=""><option value="">—</option>{(adms ?? []).map((d) => <option key={d.id} value={d.id}>{d.kind} {d.site ?? ""} (posé le {dateFr(d.inserted_at)})</option>)}</Select></Field>
              <Field label="Critères" className="sm:col-span-2"><Textarea name="criteria" rows={2} placeholder="Fièvre 39 °C, hémoculture positive au même germe que la culture du cathéter" /></Field>
              <div><Submit>Déclarer</Submit></div>
            </form>
          )}
        </Card>
      )}
      <Table head={["Début", "Patient", "Infection", "Micro-organisme", "Critères"]} empty="Aucune infection déclarée.">
        {(cases ?? []).map((c) => <tr key={c.id} data-hai={c.kind}><Td>{dateFr(c.onset_on)}</Td><Td>{fullName(c.patient as unknown as { first_name: string; last_name: string })}</Td><Td><Badge tone="warn">{HAI[c.kind]}</Badge></Td><Td>{c.organism ?? "—"}</Td><Td className="text-xs">{c.criteria}</Td></tr>)}
      </Table>
    </>
  );
}
