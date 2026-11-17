import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { HR, HR_VIEW } from "@/lib/types";
import { LEAVE_KIND, LEAVE_STATUS } from "@/lib/hr";
import { HrNav } from "../nav";
import { decideLeave, requestLeave } from "../actions";

export const metadata = { title: "Congés et absences" };
type L = { id: string; kind: string; start_date: string; end_date: string; days: number; status: string; reason: string | null;
  employee: { id: string; first_name: string; last_name: string; job_title: string; department: { code: string | null } | null } };
const OK: Record<string, string> = { approuve: "Demande approuvée.", refuse: "Demande refusée.", conge: "Absence enregistrée." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(HR_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const t = todayISO();
  const sel = "id, kind, start_date, end_date, days, status, reason, employee:employees(id, first_name, last_name, job_title, department:departments(code))";
  const [{ data: pending }, { data: upcoming }, { data: emps }] = await Promise.all([
    supabase.from("leaves").select(sel).eq("status", "demande").order("start_date"),
    supabase.from("leaves").select(sel).eq("status", "approuve").gte("end_date", t).order("start_date").limit(200),
    supabase.from("employees").select("id, first_name, last_name, matricule").eq("status", "actif").order("last_name"),
  ]);
  const hr = can(staff, HR);
  const who = (l: L) => <Link className="font-semibold text-primary" href={`/rh/personnel/${l.employee.id}`}>{l.employee.last_name.toUpperCase()} {l.employee.first_name}</Link>;
  return (
    <>
      <PageHeader title="Congés et absences" subtitle="Demandes du personnel, absences en cours et à venir" />
      <HrNav current="/rh/conges" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <h2 className="mb-3 text-lg font-bold">Demandes à traiter</h2>
      <Table head={["Agent", "Type", "Période", "Jours ouvrables", "Motif", ""]} empty="Aucune demande en attente.">
        {((pending ?? []) as unknown as L[]).map((l) => (
          <tr key={l.id} data-pending-leave>
            <Td>{who(l)}<div className="text-xs text-muted">{l.employee.job_title}{l.employee.department?.code ? ` · ${l.employee.department.code}` : ""}</div></Td>
            <Td>{LEAVE_KIND[l.kind]}</Td><Td>{dateFr(l.start_date)} → {dateFr(l.end_date)}</Td><Td>{Number(l.days)}</Td><Td className="text-sm">{l.reason ?? "—"}</Td>
            <Td>{hr && <div className="flex gap-2">
              <form action={decideLeave.bind(null, l.id, "approuve")}><Button data-approve>Approuver</Button></form>
              <form action={decideLeave.bind(null, l.id, "refuse")} className="flex gap-1"><Input name="note" placeholder="Motif du refus" className="w-36" /><Button variant="danger" data-refuse>Refuser</Button></form>
            </div>}</Td>
          </tr>))}
      </Table>
      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-3 text-lg font-bold">Absences en cours et à venir</h2>
          <Table head={["Agent", "Type", "Du", "Au", "Jours", "État"]} empty="Aucune absence prévue.">
            {((upcoming ?? []) as unknown as L[]).map((l) => (
              <tr key={l.id}><Td>{who(l)}</Td><Td>{LEAVE_KIND[l.kind]}</Td><Td>{dateFr(l.start_date)}</Td><Td>{dateFr(l.end_date)}</Td><Td>{Number(l.days)}</Td>
                <Td><Badge tone={l.start_date <= t ? "info" : "ok"}>{l.start_date <= t ? "En cours" : LEAVE_STATUS.approuve.label}</Badge></Td></tr>))}
          </Table>
        </div>
        {hr && (
          <Card title="Enregistrer une absence">
            <form action={requestLeave} className="grid gap-3">
              <input type="hidden" name="back" value="/rh/conges" /><input type="hidden" name="approve" value="1" />
              <Field label="Agent"><Select name="employee_id" required defaultValue="">{[<option key="" value="" disabled>Choisir…</option>, ...(emps ?? []).map((e) => <option key={e.id} value={e.id}>{e.last_name} {e.first_name} ({e.matricule})</option>)]}</Select></Field>
              <Field label="Type"><Select name="kind" defaultValue="maladie">{Object.entries(LEAVE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <div className="grid grid-cols-2 gap-2"><Field label="Du"><Input type="date" name="start_date" required /></Field><Field label="Au (inclus)"><Input type="date" name="end_date" required /></Field></div>
              <Field label="Motif"><Input name="reason" /></Field>
              <Button>Enregistrer</Button>
            </form>
          </Card>)}
      </div>
    </>
  );
}
