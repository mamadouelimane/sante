import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { HrNav } from "../nav";
import { addTimeEntry, exportToPayroll, saveTimeSettings } from "./actions";

export const metadata = { title: "Pointage et heures" };
const OK: Record<string, string> = { pointage: "Pointage enregistré.", parametres: "Paramètres enregistrés.", paie: "Heures supplémentaires et gardes reportées sur le bulletin." };
const h = (v: number) => (Math.round(v * 10) / 10).toLocaleString("fr-FR");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "rh", "direction"]);
  const sp = await searchParams;
  const mois = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois : todayISO().slice(0, 7);
  const supabase = await createClient();
  const [{ data: rep }, { data: emps }, { data: s }, { data: done }] = await Promise.all([
    supabase.rpc("monthly_time_report", { p_month: `${mois}-01` }),
    supabase.from("employees").select("id, first_name, last_name, matricule, job_title, department:departments(name)").eq("status", "actif").order("last_name"),
    supabase.from("time_settings").select("*").maybeSingle(),
    supabase.from("time_payroll_exports").select("employee_id").eq("month", `${mois}-01`),
  ]);
  const E = new Map(((emps ?? []) as unknown as { id: string; first_name: string; last_name: string; matricule: string; job_title: string; department: { name: string } | null }[]).map((e) => [e.id, e]));
  const exported = new Set((done ?? []).map((d) => d.employee_id));
  const rows = ((rep ?? []) as { employee_id: string; planned_h: number; worked_h: number; on_calls: number; open_entries: number }[])
    .map((r) => ({ ...r, e: E.get(r.employee_id), over: Math.max(0, Number(r.worked_h) - Number(r.planned_h)), gap: Number(r.worked_h) - Number(r.planned_h) }))
    .filter((r) => r.e).sort((a, b) => b.over - a.over || a.e!.last_name.localeCompare(b.e!.last_name));
  const edit = can(staff, ["admin", "rh"]);
  return (
    <>
      <PageHeader title="Pointage et heures" subtitle="Présences pointées comparées au planning ; heures supplémentaires et gardes reportées sur la paie du mois" />
      <HrNav current="/rh/pointage" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <form className="mb-4 flex items-end gap-2"><label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={mois} className="rounded-lg border border-line px-3 py-2" /></label><button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button></form>
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-pointage-stats>
        <Stat label="Agents pointés" value={String(rows.length)} /><Stat label="Heures supplémentaires" value={`${h(rows.reduce((t, r) => t + r.over, 0))} h`} />
        <Stat label="Gardes" value={String(rows.reduce((t, r) => t + r.on_calls, 0))} /><Stat label="Pointages sans départ" value={String(rows.reduce((t, r) => t + r.open_entries, 0))} />
      </div>
      <Table head={["Agent", "Service", "Prévu au planning", "Pointé", "Écart", "Heures sup.", "Gardes", ""]} empty="Aucun pointage ni planning ce mois-ci.">
        {rows.map((r) => (
          <tr key={r.employee_id} data-heures={r.e!.matricule}>
            <Td><Link className="text-primary" href={`/rh/personnel/${r.employee_id}`}>{r.e!.last_name.toUpperCase()} {r.e!.first_name}</Link><div className="text-xs text-muted">{r.e!.job_title}</div></Td>
            <Td className="text-sm">{r.e!.department?.name ?? "—"}</Td><Td>{h(Number(r.planned_h))} h</Td><Td>{h(Number(r.worked_h))} h{r.open_entries ? <> <Badge tone="warn">{r.open_entries} sans départ</Badge></> : null}</Td>
            <Td className={r.gap < -1 ? "text-danger" : ""}>{r.gap >= 0 ? "+" : ""}{h(r.gap)} h</Td><Td className="font-semibold">{r.over ? `${h(r.over)} h` : ""}</Td><Td>{r.on_calls || ""}</Td>
            <Td>{edit && (r.over > 0 || r.on_calls > 0) && (exported.has(r.employee_id) ? <Badge tone="ok">Reporté</Badge> : <form action={exportToPayroll.bind(null, r.employee_id, `${mois}-01`, Math.round(r.over * 100) / 100, r.on_calls)}><Button variant="ghost" className="px-2 py-1">Reporter sur la paie</Button></form>)}</Td>
          </tr>))}
      </Table>
      {edit && (
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <Card title="Saisir un pointage (oubli, correction)">
            <form action={addTimeEntry} className="grid gap-2 sm:grid-cols-3" data-form-pointage>
              <Field label="Agent" className="sm:col-span-3"><Select name="employee_id" required defaultValue=""><option value="">Choisir…</option>{[...E.values()].map((e) => <option key={e.id} value={e.id}>{e.last_name.toUpperCase()} {e.first_name} ({e.matricule})</option>)}</Select></Field>
              <Field label="Jour"><Input name="work_date" type="date" defaultValue={todayISO()} required /></Field>
              <Field label="Arrivée (heure UTC)"><Input name="clock_in" type="time" required /></Field><Field label="Départ"><Input name="clock_out" type="time" /></Field>
              <Field label="Motif" className="sm:col-span-2"><Input name="note" /></Field><div className="flex items-end"><Button variant="secondary">Enregistrer</Button></div>
            </form>
          </Card>
          <Card title="Paramètres des heures">
            <form action={saveTimeSettings} className="grid gap-2 sm:grid-cols-3" data-form-heures-parametres>
              <Field label="Majoration des heures sup. (%)"><Input name="overtime_majoration_pct" inputMode="decimal" defaultValue={s?.overtime_majoration_pct ?? ""} /></Field>
              <Field label="Durée mensuelle de référence (h)"><Input name="monthly_hours" inputMode="decimal" defaultValue={s?.monthly_hours ?? ""} /></Field>
              <Field label="Forfait par garde (FCFA)"><Input name="on_call_flat_amount" inputMode="numeric" defaultValue={s?.on_call_flat_amount ?? ""} /></Field>
              <div><Button variant="secondary">Enregistrer</Button></div>
            </form>
            <p className="mt-2 text-xs text-muted">Selon votre convention collective et votre règlement intérieur ; le taux horaire est le salaire de base divisé par la durée mensuelle de référence.</p>
          </Card>
        </div>)}
    </>
  );
}
