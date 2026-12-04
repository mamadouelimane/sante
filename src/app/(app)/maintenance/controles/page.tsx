import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { REG_DOMAIN, REG_RESULT } from "@/lib/regulatory";
import { MaintenanceNav } from "../nav";
import { createCheck } from "../controles-actions";

export const metadata = { title: "Contrôles réglementaires" };
type R = { id: string; label: string; installation: string | null; domain: string; provider: string | null; frequency_months: number; last_done_on: string | null; next_due_on: string; last_result: string | null; equipment: { id: string; name: string; inventory_number: string | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction", "qualite", "imagerie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, { data: eqs }] = await Promise.all([
    supabase.from("regulatory_checks").select("id, label, installation, domain, provider, frequency_months, last_done_on, next_due_on, last_result, equipment:equipment(id, name, inventory_number)").eq("active", true).order("next_due_on"),
    supabase.from("equipment").select("id, name, inventory_number").neq("status", "reforme").order("name"),
  ]);
  const today = todayISO(), in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const all = ((data ?? []) as unknown as R[]).filter((r) => !sp.domaine || r.domain === sp.domaine);
  const late = all.filter((r) => r.next_due_on < today), soon = all.filter((r) => r.next_due_on >= today && r.next_due_on <= in30);
  const nc = all.filter((r) => r.last_result === "non_conforme");
  const row = (r: R) => (
    <tr key={r.id} data-controle={r.label}>
      <Td><Link className="font-semibold text-primary" href={`/maintenance/controles/${r.id}`}>{r.label}</Link><div className="text-xs text-muted">{r.equipment ? <Link href={`/maintenance/equipements/${r.equipment.id}`} className="underline">{r.equipment.name}</Link> : r.installation}</div></Td>
      <Td className="text-sm">{REG_DOMAIN[r.domain]}</Td><Td className="text-sm">{r.provider ?? "—"}</Td><Td className="text-sm">tous les {r.frequency_months} mois</Td>
      <Td className="text-sm">{r.last_done_on ? dateFr(r.last_done_on) : "jamais"} {r.last_result && <Badge tone={REG_RESULT[r.last_result].tone}>{REG_RESULT[r.last_result].label}</Badge>}</Td>
      <Td><Badge tone={r.next_due_on < today ? "danger" : r.next_due_on <= in30 ? "warn" : "ok"}>{dateFr(r.next_due_on)}</Badge></Td>
    </tr>);
  return (
    <>
      <PageHeader title="Contrôles réglementaires et étalonnages" subtitle="Sécurité électrique, imagerie et radioprotection, métrologie, incendie, ascenseurs, gaz médicaux, eau : échéances, résultats, réserves et certificats" />
      <MaintenanceNav current="/maintenance/controles" />
      {sp.ok && <Notice tone="ok">Contrôle enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-controles-stats>
        <Stat label="Contrôles suivis" value={String(all.length)} /><Stat label="En retard" value={String(late.length)} />
        <Stat label="Dans les 30 jours" value={String(soon.length)} /><Stat label="Non-conformités en cours" value={String(nc.length)} />
      </div>
      <div className="mb-4 flex flex-wrap gap-1 text-sm print:hidden"><Link href="/maintenance/controles" className={`rounded-full px-3 py-1 font-semibold ${!sp.domaine ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>Tous</Link>
        {Object.entries(REG_DOMAIN).map(([k, v]) => <Link key={k} href={`/maintenance/controles?domaine=${k}`} className={`rounded-full px-3 py-1 font-semibold ${sp.domaine === k ? "bg-primary text-white" : "bg-primary-soft text-primary"}`}>{v}</Link>)}</div>
      <Table head={["Contrôle", "Domaine", "Organisme", "Périodicité", "Dernier contrôle", "Échéance"]} empty="Aucun contrôle suivi.">{all.map(row)}</Table>
      {can(staff, ["admin", "technique"]) && (
        <Card title="Nouveau contrôle à suivre" className="mt-6">
          <form action={createCheck} className="grid gap-3 sm:grid-cols-3" data-form-controle>
            <Field label="Libellé"><Input name="label" required placeholder="Contrôle de sécurité électrique" /></Field>
            <Field label="Domaine"><Select name="domain" defaultValue="securite_electrique">{Object.entries(REG_DOMAIN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Équipement"><Select name="equipment_id" defaultValue=""><option value="">— (installation)</option>{(eqs ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}{e.inventory_number ? ` (${e.inventory_number})` : ""}</option>)}</Select></Field>
            <Field label="ou installation"><Input name="installation" placeholder="Ascenseur du bâtiment B" /></Field>
            <Field label="Organisme ou prestataire"><Input name="provider" /></Field>
            <Field label="Périodicité (mois)" hint="Selon la réglementation et les recommandations du fabricant"><Input name="frequency_months" type="number" min={1} max={120} required /></Field>
            <Field label="Prochaine échéance"><Input name="next_due_on" type="date" /></Field>
            <div className="flex items-end"><Button>Ajouter</Button></div>
          </form>
        </Card>)}
    </>
  );
}
