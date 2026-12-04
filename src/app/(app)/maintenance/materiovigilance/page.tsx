import Link from "next/link";
import { Badge, Button, Card, Field, Input, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { CONSEQUENCE, MV_STATUS, VIGILANCE_VIEW } from "@/lib/materiovigilance";
import { matches } from "@/lib/recall-match";
import { MaintenanceNav } from "../nav";
import { addRecall } from "../vigilance-actions";

export const metadata = { title: "Matériovigilance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...VIGILANCE_VIEW]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: inc }, { data: rec }, { data: eqs }, { data: acts }] = await Promise.all([
    supabase.from("device_incidents").select("id, number, occurred_at, device_name, consequence, status, authority_declared_on, equipment:equipment(name)").order("occurred_at", { ascending: false }).limit(200),
    supabase.from("device_recalls").select("id, manufacturer, model, reference, title, issued_on").order("issued_on", { ascending: false }),
    supabase.from("equipment").select("id, brand, model").neq("status", "reforme"),
    supabase.from("device_recall_actions").select("recall_id, equipment_id"),
  ]);
  const is = (inc ?? []) as unknown as { id: string; number: string; occurred_at: string; device_name: string | null; consequence: string; status: string; authority_declared_on: string | null; equipment: { name: string } | null }[];
  const year = is.filter((i) => Date.parse(i.occurred_at) > Date.now() - 365 * 864e5);
  const recalls = ((rec ?? []) as { id: string; manufacturer: string; model: string; reference: string | null; title: string; issued_on: string }[]).map((r) => {
    const concerned = (eqs ?? []).filter((e) => matches(e, r));
    const done = concerned.filter((e) => (acts ?? []).some((a) => a.recall_id === r.id && a.equipment_id === e.id)).length;
    return { ...r, concerned: concerned.length, done };
  });
  const manage = can(staff, ["admin", "technique", "qualite"]);
  return (
    <>
      <PageHeader title="Matériovigilance" subtitle="Incidents mettant en cause un dispositif médical, déclarations à l'autorité compétente, alertes et rappels des fabricants rapprochés du parc"
        actions={<LinkButton href="/maintenance/materiovigilance/declarer">Déclarer un incident</LinkButton>} />
      <MaintenanceNav current="/maintenance/materiovigilance" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-mv-stats>
        <Stat label="Incidents (12 mois)" value={String(year.length)} hint={`${year.filter((i) => ["grave", "deces"].includes(i.consequence)).length} grave(s)`} />
        <Stat label="À analyser" value={String(is.filter((i) => ["declare", "en_analyse"].includes(i.status)).length)} />
        <Stat label="Déclarés à l'autorité" value={String(is.filter((i) => i.authority_declared_on).length)} />
        <Stat label="Rappels à traiter" value={String(recalls.filter((r) => r.done < r.concerned).length)} hint="équipements concernés sans mesure enregistrée" />
      </div>
      <h2 className="mb-2 text-base font-semibold">Incidents</h2>
      <Table head={["N°", "Date", "Dispositif", "Conséquence", "État", "Déclaration à l'autorité"]} empty="Aucun incident déclaré.">
        {is.map((i) => (
          <tr key={i.id} data-incident={i.number}><Td><Link className="font-semibold text-primary" href={`/maintenance/materiovigilance/${i.id}`}>{i.number}</Link></Td><Td>{dateFr(i.occurred_at)}</Td><Td>{i.equipment?.name ?? i.device_name}</Td>
            <Td><Badge tone={CONSEQUENCE[i.consequence].tone}>{CONSEQUENCE[i.consequence].label}</Badge></Td><Td><Badge tone={MV_STATUS[i.status].tone}>{MV_STATUS[i.status].label}</Badge></Td><Td>{i.authority_declared_on ? dateFr(i.authority_declared_on) : "—"}</Td></tr>))}
      </Table>
      <h2 className="mb-2 mt-6 text-base font-semibold">Alertes et rappels des fabricants</h2>
      <Table head={["Date", "Fabricant et modèle", "Objet", "Équipements du parc concernés", ""]} empty="Aucune alerte enregistrée.">
        {recalls.map((r) => (
          <tr key={r.id} data-rappel={r.model}><Td>{dateFr(r.issued_on)}</Td><Td>{r.manufacturer} · {r.model}{r.reference ? ` · ${r.reference}` : ""}</Td><Td className="text-sm">{r.title}</Td>
            <Td>{r.concerned === 0 ? "aucun" : <Badge tone={r.done < r.concerned ? "warn" : "ok"}>{r.done} / {r.concerned} traité(s)</Badge>}</Td>
            <Td><Link className="text-primary underline" href={`/maintenance/materiovigilance/rappel/${r.id}`}>Ouvrir</Link></Td></tr>))}
      </Table>
      {manage && (
        <Card title="Enregistrer une alerte ou un rappel" className="mt-6">
          <form action={addRecall} className="grid gap-3 sm:grid-cols-3" data-form-rappel>
            <Field label="Fabricant"><Input name="manufacturer" required /></Field>
            <Field label="Modèle concerné"><Input name="model" required /></Field>
            <Field label="Référence de l'avis"><Input name="reference" /></Field>
            <Field label="Objet" className="sm:col-span-2"><Input name="title" required /></Field>
            <Field label="Date de l'avis"><Input name="issued_on" type="date" /></Field>
            <Field label="Mesure demandée" className="sm:col-span-2"><Input name="action_required" required /></Field>
            <Field label="Source"><Input name="source" placeholder="Fabricant, autorité, fournisseur" /></Field>
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>)}
    </>
  );
}
