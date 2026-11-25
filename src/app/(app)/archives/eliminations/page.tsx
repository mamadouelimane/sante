import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ARCHIVISTS, ELIM_STATUS, FINAL_ACTION } from "@/lib/archives";
import { ArchivesNav } from "../nav";
import { proposeElimination } from "../actions";

export const metadata = { title: "Éliminations" };
type E = { id: string; number: string | null; status: string; created_at: string; executed_at: string | null; units: { unit_id: string }[] };
type U = { id: string; number: string; title: string; retention_until: string; final_action: string; box: string | null; series: { code: string } | null; department: { name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: elims }, { data: due }, { data: pending }] = await Promise.all([
    supabase.from("archive_eliminations").select("id, number, status, created_at, executed_at, units:archive_elimination_units(unit_id)").order("created_at", { ascending: false }).limit(50),
    supabase.from("archive_units").select("id, number, title, retention_until, final_action, box, series:archive_series(code), department:departments(name)")
      .in("status", ["archive", "en_service"]).lt("retention_until", today).eq("legal_hold", false).neq("final_action", "conservation").order("retention_until").limit(300),
    supabase.from("archive_elimination_units").select("unit_id, elimination:archive_eliminations!inner(status)").in("elimination.status", ["en_validation", "autorisee"]),
  ]);
  const busy = new Set((pending ?? []).map((p) => p.unit_id));
  const eligible = ((due ?? []) as unknown as U[]).filter((u) => !busy.has(u.id));
  return (
    <>
      <PageHeader title="Éliminations réglementaires" subtitle="Une unité n'est détruite qu'après échéance de sa durée de conservation, sans gel, et sur autorisation du circuit de validation" />
      <ArchivesNav current="/archives/eliminations" archivist={archivist} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card title={`Durée de conservation échue (${eligible.length})`}>
          {eligible.length === 0 ? <p className="text-sm text-muted">Aucune unité éliminable aujourd&apos;hui.</p> : archivist ? (
            <form action={proposeElimination} className="flex flex-col gap-3" data-elim-form>
              <Table head={["", "Cote", "Intitulé", "Échéance", "Sort"]}>
                {eligible.map((u) => (
                  <tr key={u.id} data-eligible={u.number}><Td><input type="checkbox" name="units" value={u.id} aria-label={`Sélectionner ${u.number}`} /></Td>
                    <Td><Link className="text-primary" href={`/archives/unites/${u.id}`}>{u.number}</Link></Td><Td className="text-sm">{u.title}<div className="text-xs text-muted">{u.series?.code}{u.department ? ` · ${u.department.name}` : ""}</div></Td>
                    <Td className="text-sm">{dateFr(u.retention_until)}</Td><Td className="text-sm">{FINAL_ACTION[u.final_action]}</Td></tr>))}
              </Table>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Mode de destruction"><Select name="method" defaultValue="broyage"><option value="broyage">Broyage</option><option value="incineration">Incinération</option><option value="effacement">Effacement sécurisé</option><option value="prestataire">Prestataire agréé (certificat)</option></Select></Field>
                <Field label="Observations"><Input name="note" /></Field>
              </div>
              <Submit>Proposer la liste à l&apos;élimination</Submit>
            </form>) : (
            <ul className="text-sm">{eligible.map((u) => <li key={u.id}>{u.number} · {u.title}</li>)}</ul>)}
        </Card>
        <Card title="Bordereaux d'élimination">
          <Table head={["N°", "Unités", "Date", "État"]} empty="Aucune élimination.">
            {((elims ?? []) as unknown as E[]).map((e) => (
              <tr key={e.id} data-elim={e.number}><Td><Link className="font-semibold text-primary" href={`/archives/eliminations/${e.id}`}>{e.number}</Link></Td><Td>{e.units.length}</Td>
                <Td className="text-sm">{dateFr(e.executed_at ?? e.created_at)}</Td><Td><Badge tone={ELIM_STATUS[e.status].tone}>{ELIM_STATUS[e.status].label}</Badge></Td></tr>))}
          </Table>
        </Card>
      </div>
    </>
  );
}
