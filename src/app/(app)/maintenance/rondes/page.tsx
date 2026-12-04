import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td, Textarea } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { MaintenanceNav } from "../nav";
import { createRound } from "../rondes-actions";

export const metadata = { title: "Rondes techniques" };
const FREQ: Record<string, [string, number]> = { quotidienne: ["Chaque jour", 1], hebdomadaire: ["Chaque semaine", 7], mensuelle: ["Chaque mois", 31] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: ts }, { data: runs }, { data: eqs }] = await Promise.all([
    supabase.from("round_templates").select("id, name, frequency, location, round_items(id)").eq("active", true).order("name"),
    supabase.from("round_runs").select("template_id, done_at, anomalies").gte("done_at", new Date(Date.now() - 35 * 864e5).toISOString()).order("done_at", { ascending: false }),
    supabase.from("equipment").select("id, name").neq("status", "reforme").order("name"),
  ]);
  const rs = (runs ?? []) as { template_id: string; done_at: string; anomalies: number }[];
  return (
    <>
      <PageHeader title="Rondes techniques" subtitle="Relevés réguliers des installations (groupe électrogène, chaîne du froid, fluides médicaux…) ; toute anomalie ouvre un ordre de travail" />
      <MaintenanceNav current="/maintenance/rondes" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Table head={["Ronde", "Fréquence", "Points", "Dernière ronde", "Anomalies (14 j)", ""]} empty="Aucune ronde définie.">
        {((ts ?? []) as unknown as { id: string; name: string; frequency: string; location: string | null; round_items: { id: string }[] }[]).map((t) => {
          const mine = rs.filter((r) => r.template_id === t.id), last = mine[0];
          const late = !last || Date.now() - Date.parse(last.done_at) > FREQ[t.frequency][1] * 864e5;
          const an = mine.filter((r) => Date.parse(r.done_at) > Date.now() - 14 * 864e5).reduce((s, r) => s + r.anomalies, 0);
          return (
            <tr key={t.id} data-ronde={t.name}>
              <Td><Link className="font-semibold text-primary" href={`/maintenance/rondes/${t.id}`}>{t.name}</Link><div className="text-xs text-muted">{t.location}</div></Td>
              <Td>{FREQ[t.frequency][0]}</Td><Td>{t.round_items.length}</Td>
              <Td>{last ? dateTimeFr(last.done_at) : "jamais"} {late && <Badge tone="warn">à faire</Badge>}</Td>
              <Td>{an ? <Badge tone="danger">{an}</Badge> : "0"}</Td>
              <Td>{can(staff, ["admin", "technique"]) && <Link className="text-primary underline" href={`/maintenance/rondes/${t.id}`}>Faire la ronde</Link>}</Td>
            </tr>);
        })}
      </Table>
      {can(staff, ["admin", "technique"]) && (
        <Card title="Nouvelle ronde" className="mt-6">
          <form action={createRound} className="grid gap-3 sm:grid-cols-3" data-form-ronde>
            <Field label="Nom"><Input name="name" required placeholder="Climatisation du bloc" /></Field>
            <Field label="Fréquence"><Select name="frequency" defaultValue="quotidienne">{Object.entries(FREQ).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Équipement concerné"><Select name="equipment_id" defaultValue=""><option value="">—</option>{(eqs ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select></Field>
            <Field label="Lieu" className="sm:col-span-3"><Input name="location" /></Field>
            <Field label="Points à relever (un par ligne)" hint="Mesure : « Libellé ; unité ; minimum ; maximum » (une borne peut rester vide). Contrôle visuel : « Libellé » seul." className="sm:col-span-3">
              <Textarea name="items" rows={5} placeholder={"Température de la salle ; °C ; 18 ; 24\nHumidité ; % ; 40 ; 60\nFiltres propres"} required /></Field>
            <div><Button>Créer la ronde</Button></div>
          </form>
        </Card>)}
    </>
  );
}
