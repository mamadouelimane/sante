import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { REG_DOMAIN, REG_RESULT } from "@/lib/regulatory";
import { MaintenanceNav } from "../../nav";
import { recordCheckResult, toggleCheck } from "../../controles-actions";

export const metadata = { title: "Contrôle réglementaire" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction", "qualite", "imagerie"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: c } = await supabase.from("regulatory_checks").select("*, equipment:equipment(id, name, inventory_number, location)").eq("id", id).maybeSingle();
  if (!c) notFound();
  const { data: rs } = await supabase.from("regulatory_check_results").select("id, done_on, result, provider, observations, certificate_ref, cost, work_order:work_orders(id, number, status)").eq("check_id", id).order("done_on", { ascending: false });
  const eq = c.equipment as { id: string; name: string; inventory_number: string | null; location: string | null } | null;
  return (
    <>
      <PageHeader title={c.label} subtitle={`${REG_DOMAIN[c.domain]} · ${eq ? eq.name : c.installation} · tous les ${c.frequency_months} mois · échéance ${dateFr(c.next_due_on)}${c.active ? "" : " · suivi arrêté"}`}
        actions={<Link className="text-sm text-primary" href="/maintenance/controles">← Contrôles</Link>} />
      <MaintenanceNav current="/maintenance/controles" />
      {sp.ok && <Notice tone={sp.ok === "conforme" ? "ok" : "warn"}>Résultat enregistré.{sp.ok !== "conforme" ? " Un ordre de travail a été ouvert pour traiter les observations." : ""}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Table head={["Date", "Résultat", "Organisme", "Observations", "Rapport ou certificat", "Coût", "Suite donnée"]} empty="Aucun contrôle réalisé.">
        {((rs ?? []) as unknown as { id: string; done_on: string; result: string; provider: string | null; observations: string | null; certificate_ref: string | null; cost: number; work_order: { id: string; number: string; status: string } | null }[]).map((r) => (
          <tr key={r.id} data-resultat={r.result}><Td>{dateFr(r.done_on)}</Td><Td><Badge tone={REG_RESULT[r.result].tone}>{REG_RESULT[r.result].label}</Badge></Td><Td className="text-sm">{r.provider}</Td><Td className="text-sm">{r.observations}</Td><Td className="text-sm">{r.certificate_ref}</Td><Td className="tabular-nums">{r.cost ? fcfa(r.cost) : ""}</Td>
            <Td>{r.work_order && <Link className="text-primary underline" href={`/maintenance/ot/${r.work_order.id}`}>{r.work_order.number}</Link>}</Td></tr>))}
      </Table>
      {can(staff, ["admin", "technique"]) && (
        <Card title="Enregistrer un contrôle réalisé" className="mt-6">
          <form action={recordCheckResult.bind(null, id)} className="grid gap-3 sm:grid-cols-3" data-form-resultat>
            <Field label="Date"><Input name="done_on" type="date" defaultValue={todayISO()} max={todayISO()} required /></Field>
            <Field label="Résultat"><Select name="result" defaultValue="conforme">{Object.entries(REG_RESULT).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
            <Field label="Organisme"><Input name="provider" defaultValue={c.provider ?? ""} /></Field>
            <Field label="Observations (obligatoires si réserves)" className="sm:col-span-2"><Input name="observations" /></Field>
            <Field label="N° de rapport ou de certificat"><Input name="certificate_ref" /></Field>
            <Field label="Coût (FCFA)"><Input name="cost" type="number" min={0} defaultValue={0} /></Field>
            <div className="flex items-end"><Button>Enregistrer</Button></div>
          </form>
          <form action={toggleCheck.bind(null, id, !c.active)} className="mt-3"><button className="text-sm text-muted underline">{c.active ? "Arrêter le suivi de ce contrôle" : "Reprendre le suivi"}</button></form>
        </Card>)}
    </>
  );
}
