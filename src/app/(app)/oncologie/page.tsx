import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { BASIS, CANCER_STATUS } from "@/lib/specialties";
import { addCase, seedProtocols } from "./actions";

export const metadata = { title: "Cancérologie" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "pharmacie", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: cases }, { count: nProt }] = await Promise.all([
    supabase.from("cancer_cases").select("id, icd_code, site, stage, status, diagnosed_on, patient:patients(first_name, last_name, file_number, sex, birth_date), boards:tumor_boards(id), cycles:chemo_cycles(status)").order("diagnosed_on", { ascending: false }).limit(300),
    supabase.from("chemo_protocols").select("id", { count: "exact", head: true }),
  ]);
  const y = String(new Date().getFullYear());
  const list = cases ?? [];
  const newThisYear = list.filter((c) => c.diagnosed_on.startsWith(y));
  const sites = new Map<string, number>(); for (const c of newThisYear) sites.set(c.site, (sites.get(c.site) ?? 0) + 1);
  const noRcp = list.filter((c) => ["bilan", "traitement"].includes(c.status) && !(c.boards ?? []).length).length;
  return (
    <>
      <PageHeader title="Cancérologie" subtitle="Registre des cancers, réunions de concertation (RCP) et chimiothérapie"
        actions={<><Link className="text-sm font-semibold text-primary" href="/oncologie/hopital-de-jour">Hôpital de jour</Link><Link className="text-sm font-semibold text-primary" href="/oncologie/indicateurs">Indicateurs</Link><Link className="text-sm font-semibold text-primary" href={`/oncologie/registre?annee=${y}`} prefetch={false}>Export du registre {y} (CSV)</Link></>} />
      {sp.ok === "protocoles" && <Notice tone="ok">Protocoles de référence chargés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label={`Nouveaux cas ${y}`} value={newThisYear.length} />
        <Stat label="Patients suivis" value={list.filter((c) => !["decede", "perdu_de_vue", "remission"].includes(c.status)).length} />
        <Stat label="Sans décision de RCP" value={noRcp} />
        <Stat label="Localisations les plus fréquentes" value={[...sites.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([s]) => s).join(", ") || "—"} />
      </div>
      {(nProt ?? 0) === 0 && can(staff, ["admin", "medecin", "pharmacie"]) && <Card className="mb-6"><form action={seedProtocols} className="flex items-center gap-3"><span className="text-sm">Aucun protocole de chimiothérapie.</span><Submit variant="secondary" data-seed-chemo>Charger les protocoles de référence</Submit></form></Card>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Patient", "Localisation", "Stade", "Diagnostic", "RCP", "État"]} empty="Aucun dossier.">
            {list.map((c) => { const p = c.patient as unknown as { first_name: string; last_name: string; file_number: string }; return (
              <tr key={c.id} data-case={p.file_number}>
                <Td><Link className="font-semibold text-primary" href={`/oncologie/${c.id}`}>{fullName(p)}</Link><div className="text-xs text-muted">{p.file_number}</div></Td>
                <Td>{c.site}<div className="font-mono text-xs text-muted">{c.icd_code}</div></Td>
                <Td>{c.stage ?? "—"}</Td><Td>{dateFr(c.diagnosed_on)}</Td>
                <Td>{(c.boards ?? []).length ? <Badge tone="ok">{(c.boards ?? []).length}</Badge> : <Badge tone="warn">aucune</Badge>}</Td>
                <Td><Badge tone={CANCER_STATUS[c.status][1]}>{CANCER_STATUS[c.status][0]}</Badge></Td>
              </tr>); })}
          </Table>
        </div>
        {can(staff, ["admin", "medecin"]) && (
          <Card title="Nouveau dossier de cancérologie">
            <form action={addCase} className="flex flex-col gap-3">
              <Field label="Numéro de dossier du patient"><Input name="file" required /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Code CIM-10"><Input name="icd" required placeholder="C50.9" /></Field>
                <Field label="Date du diagnostic"><Input name="date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></Field>
              </div>
              <Field label="Localisation"><Input name="site" required placeholder="Sein" /></Field>
              <Field label="Type histologique"><Input name="histology" placeholder="Carcinome canalaire infiltrant" /></Field>
              <Field label="Base du diagnostic"><Select name="basis">{Object.entries(BASIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="TNM"><Input name="tnm" placeholder="T2N1M0" /></Field>
                <Field label="Stade"><Select name="stage" defaultValue=""><option value="">—</option>{["0", "I", "II", "III", "IV", "inconnu"].map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
              </div>
              <Submit data-add-case>Créer le dossier</Submit>
            </form>
          </Card>)}
      </div>
    </>
  );
}
