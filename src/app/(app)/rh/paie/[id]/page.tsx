import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING_VIEW, HR, HR_VIEW } from "@/lib/types";
import { PAY_MODE, RUN_STATUS, monthFr } from "@/lib/hr";
import { HrNav } from "../../nav";
import { payPayRun, preparePayRun, validatePayRun } from "../../actions";

export const metadata = { title: "Paie du mois" };
const OK: Record<string, string> = { preparee: "Bulletins préparés.", validee: "Paie validée : l'écriture de salaires est passée en comptabilité.", payee: "Salaires payés : écritures de paiement passées." };
type S = { id: string; gross: number; net: number; employer_cost: number; ir: number; trimf: number; unpaid_days: number; payment_method: string | null;
  ipres_rg_emp: number; ipres_rc_emp: number; ipm_emp: number; deductions: number;
  employee: { matricule: string; first_name: string; last_name: string; job_title: string }; department: { code: string | null } | null };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(HR_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("pay_runs").select("*").eq("id", id).maybeSingle();
  if (!r) notFound();
  const { data } = await supabase.from("payslips").select("id, gross, net, employer_cost, ir, trimf, unpaid_days, payment_method, ipres_rg_emp, ipres_rc_emp, ipm_emp, deductions, employee:employees(matricule, first_name, last_name, job_title), department:departments(code)").eq("run_id", id);
  const rows = ((data ?? []) as unknown as S[]).sort((a, b) => a.employee.last_name.localeCompare(b.employee.last_name));
  const byMode = Object.entries(rows.reduce<Record<string, number>>((a, s) => ({ ...a, [s.payment_method ?? "virement"]: (a[s.payment_method ?? "virement"] ?? 0) + Number(s.net) }), {}));
  const tax = rows.reduce((t, s) => t + Number(s.ir) + Number(s.trimf), 0);
  const hr = can(staff, HR);
  const { data: salaryEntry } = r.status !== "brouillon" && can(staff, ACCOUNTING_VIEW)
    ? await supabase.from("journal_entries").select("id, number").eq("source_type", "paie").eq("source_id", id).maybeSingle()
    : { data: null };
  return (
    <>
      <PageHeader title={`Paie de ${monthFr(r.month).toLowerCase()}`} subtitle={`${rows.length} bulletin(s)`}
        actions={<LinkButton prefetch={false} variant="secondary" href={`/rh/paie/export/${id}`}>Livre de paie (CSV)</LinkButton>} />
      <HrNav current="/rh/paie" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-5" data-run-kpis>
        <Stat label="État" value={<Badge tone={RUN_STATUS[r.status]?.tone}>{RUN_STATUS[r.status]?.label}</Badge>} />
        <Stat label="Brut" value={fcfa(r.gross)} />
        <Stat label="Net à payer" value={fcfa(r.net)} />
        <Stat label="IR et TRIMF retenus" value={fcfa(tax)} />
        <Stat label="Coût employeur" value={fcfa(r.employer_cost)} />
      </div>
      {salaryEntry && (
        <Link className="mb-6 inline-block font-semibold text-primary underline" href={`/comptabilite/ecritures/${salaryEntry.id}`}>
          Voir l’écriture de salaires {salaryEntry.number}
        </Link>
      )}
      {hr && r.status === "brouillon" && (
        <Card className="mb-6" title="Avant validation">
          <p className="mb-3 text-sm text-muted">Vérifiez chaque bulletin et ajoutez les éléments variables du mois. La validation verrouille les bulletins, les rend visibles aux agents et passe l&apos;écriture de salaires en comptabilité, ventilée par service.</p>
          <div className="flex flex-wrap gap-3">
            <form action={preparePayRun}><input type="hidden" name="month" value={r.month.slice(0, 7)} /><Button variant="secondary">Recalculer et ajouter les nouveaux agents</Button></form>
            <form action={validatePayRun.bind(null, id)}><Button data-validate>Valider la paie</Button></form>
          </div>
        </Card>)}
      {can(staff, ["admin", "rh", "comptable"]) && r.status === "valide" && (
        <Card className="mb-6" title="Paiement des salaires">
          <p className="mb-3 text-sm">{byMode.map(([m, v]) => `${PAY_MODE[m]} : ${fcfa(v)}`).join(" · ")}</p>
          <form action={payPayRun.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <Field label="Date du paiement"><Input type="date" name="paid_on" defaultValue={todayISO()} /></Field>
            <Button data-pay-run>Enregistrer le paiement</Button>
          </form>
        </Card>)}
      <Table head={["Matricule", "Agent", "Service", "Brut", "Cotisations", "IR + TRIMF", "Retenues", "Net", "Paiement"]} empty="Aucun bulletin.">
        {rows.map((s) => (
          <tr key={s.id} data-slip={s.employee.matricule}>
            <Td className="font-mono text-sm">{s.employee.matricule}</Td>
            <Td><Link className="font-semibold text-primary" href={`/rh/paie/bulletin/${s.id}`}>{s.employee.last_name.toUpperCase()} {s.employee.first_name}</Link>
              <div className="text-xs text-muted">{s.employee.job_title}{Number(s.unpaid_days) ? ` · ${Number(s.unpaid_days)} j non payés` : ""}</div></Td>
            <Td className="text-sm">{s.department?.code ?? "—"}</Td>
            <Td className="tabular-nums">{fcfa(s.gross)}</Td>
            <Td className="tabular-nums">{fcfa(Number(s.ipres_rg_emp) + Number(s.ipres_rc_emp) + Number(s.ipm_emp))}</Td>
            <Td className="tabular-nums">{fcfa(Number(s.ir) + Number(s.trimf))}</Td>
            <Td className="tabular-nums">{Number(s.deductions) ? fcfa(s.deductions) : "—"}</Td>
            <Td className="tabular-nums font-semibold">{fcfa(s.net)}</Td>
            <Td className="text-sm">{PAY_MODE[s.payment_method ?? "virement"]}</Td>
          </tr>))}
      </Table>
    </>
  );
}
