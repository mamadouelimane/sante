import Link from "next/link";
import { Badge, Button, Card, Field, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CSTATUS, contractScore, type Obj } from "@/lib/contracts";
import { createContract } from "./actions";

export const metadata = { title: "Contrats d'objectifs des services" };
type C = { id: string; year: number; status: string; final_score: number | null; head_signed_at: string | null; director_signed_at: string | null; department: { name: string; pole: string | null }; service_contract_objectives: Obj[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: mine } = await supabase.rpc("my_departments");
  const dir = can(staff, ["admin", "direction", "comptable"]);
  if (!dir && !(mine ?? []).length) redirect("/");
  const y0 = new Date().getUTCFullYear();
  const year = Number(sp.annee) >= 2020 && Number(sp.annee) <= 2100 ? Number(sp.annee) : y0;
  const [{ data }, { data: deps }] = await Promise.all([
    supabase.from("service_contracts").select("id, year, status, final_score, head_signed_at, director_signed_at, department:departments(name, pole), service_contract_objectives(*)").eq("year", year),
    supabase.from("departments").select("id, name").eq("active", true).neq("kind", "administration").order("sort").order("name"),
  ]);
  const cs = ((data ?? []) as unknown as C[]).sort((a, b) => a.department.name.localeCompare(b.department.name));
  return (
    <>
      <PageHeader title={`Contrats d'objectifs et de moyens ${year}`} subtitle="Un contrat annuel par service : objectifs pondérés, moyens accordés, double signature, relevés trimestriels et évaluation"
        actions={<Link className="text-sm text-primary" href="/tableaux-de-bord">← Tableaux de bord</Link>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <form className="mb-4"><label className="text-sm font-medium">Année <input name="annee" type="number" defaultValue={year} className="ml-2 w-24 rounded-lg border border-line px-3 py-2" /></label></form>
      <Table head={["Service", "Pôle", "Objectifs", "Signatures", "Atteinte à date", "État"]} empty="Aucun contrat pour cette année.">
        {cs.map((c) => { const sc = c.status === "evalue" ? c.final_score : contractScore(c.service_contract_objectives); return (
          <tr key={c.id} data-contrat={c.department.name}><Td><Link className="font-semibold text-primary" href={`/tableaux-de-bord/contrats/${c.id}`}>{c.department.name}</Link></Td><Td className="text-sm">{c.department.pole}</Td><Td className="tabular-nums">{c.service_contract_objectives.length}</Td>
            <Td className="text-xs">{c.head_signed_at ? "chef ✓" : "chef —"} · {c.director_signed_at ? "direction ✓" : "direction —"}</Td>
            <Td>{sc === null ? "—" : <Badge tone={sc >= 95 ? "ok" : sc >= 80 ? "warn" : "danger"}>{sc} %</Badge>}</Td><Td><Badge tone={CSTATUS[c.status][1]}>{CSTATUS[c.status][0]}</Badge></Td></tr>); })}
      </Table>
      {can(staff, ["admin", "direction"]) && (
        <Card title="Préparer un contrat" className="mt-6">
          <form action={createContract} className="flex flex-wrap items-end gap-2" data-form-contrat>
            <input type="hidden" name="year" value={year} />
            <Field label="Service"><Select name="department_id">{(deps ?? []).filter((d) => !cs.some((c) => c.department.name === d.name)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Button>Créer le contrat {year}</Button>
          </form>
        </Card>)}
    </>
  );
}
