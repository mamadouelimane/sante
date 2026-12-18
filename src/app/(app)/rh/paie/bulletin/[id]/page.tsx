import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Card, Field, Input, Notice, Select } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { HR, HR_VIEW } from "@/lib/types";
import { CONTRACT, ITEM_KIND, PAY_MODE, monthFr } from "@/lib/hr";
import { addPayItem, recomputeSlip, removePayItem } from "../../../actions";

export const metadata = { title: "Bulletin de paie" };
const n = (v: unknown) => Number(v ?? 0);

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: s } = await supabase.from("payslips")
    .select("*, run:pay_runs(id, month, status), employee:employees(matricule, first_name, last_name, hire_date, contract_type, ipres_number, css_number, marital_status, children), department:departments(name), payslip_items(id, kind, label, amount)")
    .eq("id", id).maybeSingle();
  if (!s) notFound();
  const run = s.run as { id: string; month: string; status: string };
  const e = s.employee as { matricule: string; first_name: string; last_name: string; hire_date: string; contract_type: string; ipres_number: string | null; css_number: string | null };
  const items = (s.payslip_items ?? []) as { id: string; kind: string; label: string; amount: number }[];
  const editable = can(staff, HR) && run.status === "brouillon";
  const line = (label: string, base: React.ReactNode, gain?: number, ret?: number, er?: number, key?: string) => (
    <tr key={key ?? label} className="border-b border-line/60">
      <td className="py-1.5 wrap-anywhere">{label}</td><td className="py-1.5 text-right tabular-nums text-muted" data-label="Base / taux">{base}</td>
      <td className="py-1.5 text-right tabular-nums" data-label="Gain">{gain ? fcfa(gain) : ""}</td>
      <td className="py-1.5 text-right tabular-nums" data-label="Retenue">{ret ? fcfa(ret) : ""}</td>
      <td className="py-1.5 text-right tabular-nums text-muted" data-label="Part employeur">{er ? fcfa(er) : ""}</td>
    </tr>);
  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-4 flex items-center justify-between">
        <Link className="text-sm text-primary" href={can(staff, HR_VIEW) ? `/rh/paie/${run.id}` : "/mon-espace"}>← Retour</Link>
        <PrintButton />
      </div>
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok && <Notice tone="ok">Bulletin recalculé.</Notice>}
      <article className="print-area rounded-xl border border-line bg-white p-4 text-sm sm:p-8 print:p-8" data-payslip>
        <PrintHeader clinic={staff.clinic} title="BULLETIN DE PAIE" right={<div className="text-right text-xs"><b>{monthFr(run.month)}</b><br />{run.status === "brouillon" ? "PROJET — non validé" : "Paie validée"}</div>} />
        <div className="mb-4 grid gap-4 rounded-lg bg-bg p-4 wrap-anywhere sm:grid-cols-2 print:grid-cols-2">
          <div><b>{e.last_name.toUpperCase()} {e.first_name}</b><br />Matricule {e.matricule}<br />{s.job_title}{s.category ? ` · ${s.category}` : ""}{s.is_cadre ? " · cadre" : ""}<br />{(s.department as { name: string } | null)?.name ?? ""}</div>
          <div className="sm:text-right print:text-right">{CONTRACT[e.contract_type]?.split(" (")[0]} depuis le {dateFr(e.hire_date)}<br />IPRES {e.ipres_number ?? "—"} · CSS {e.css_number ?? "—"}<br />Parts fiscales : {n(s.tax_parts)}<br />Paiement : {PAY_MODE[s.payment_method ?? "virement"]}</div>
        </div>
        <table className="w-full" data-stack>
          <thead><tr className="border-b-2 border-ink text-left text-xs uppercase text-muted"><th className="py-1">Rubrique</th><th className="py-1 text-right">Base / taux</th><th className="py-1 text-right">Gains</th><th className="py-1 text-right">Retenues</th><th className="py-1 text-right">Part employeur</th></tr></thead>
          <tbody>
            {line("Salaire de base", n(s.unpaid_days) ? `${fcfa(s.base_salary)} − ${n(s.unpaid_days)} j` : fcfa(s.base_salary), n(s.base_paid))}
            {n(s.seniority) > 0 && line("Prime d'ancienneté", `${n(s.seniority_rate)} %`, n(s.seniority))}
            {n(s.housing) > 0 && line("Indemnité de logement", "", n(s.housing))}
            {n(s.responsibility) > 0 && line("Prime de responsabilité", "", n(s.responsibility))}
            {n(s.transport) > 0 && line("Indemnité de transport", "", n(s.transport))}
            {items.filter((i) => i.kind !== "retenue").map((i) => line(i.label, i.kind === "gain_exonere" ? "non soumis" : "", n(i.amount), 0, 0, i.id))}
            <tr className="border-b-2 border-ink font-bold"><td className="py-1.5">SALAIRE BRUT</td><td className="py-1.5 text-right tabular-nums text-muted" data-label="Base soumise">{fcfa(s.social_base)}</td><td className="py-1.5 text-right tabular-nums" data-label="Brut" data-gross>{fcfa(s.gross)}</td><td /><td /></tr>
            {line("IPRES régime général", "plafonné", 0, n(s.ipres_rg_emp), n(s.ipres_rg_er))}
            {s.is_cadre && line("IPRES régime cadre", "", 0, n(s.ipres_rc_emp), n(s.ipres_rc_er))}
            {(n(s.ipm_emp) > 0 || n(s.ipm_er) > 0) && line("IPM (maladie)", "plafonné", 0, n(s.ipm_emp), n(s.ipm_er))}
            {line("CSS prestations familiales", "", 0, 0, n(s.css_pf))}
            {line("CSS accidents du travail", "", 0, 0, n(s.css_at))}
            {line("Contribution forfaitaire (CFCE)", "", 0, 0, n(s.cfce))}
            {line("Impôt sur le revenu", `revenu imposable annuel ${fcfa(s.taxable_annual)}`, 0, n(s.ir))}
            {line("TRIMF", "", 0, n(s.trimf))}
            {items.filter((i) => i.kind === "retenue").map((i) => line(i.label, "", 0, n(i.amount), 0, i.id))}
          </tbody>
        </table>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-primary/10 p-4">
          <div className="text-xs text-muted">Coût total employeur : {fcfa(s.employer_cost)}</div>
          <div className="text-lg font-bold">NET À PAYER : <span data-net>{fcfa(s.net)}</span></div>
        </div>
        <p className="mt-6 text-xs text-muted">Conservez ce bulletin sans limitation de durée. Les taux appliqués sont ceux paramétrés par l&apos;établissement.</p>
      </article>
      {editable && (
        <div className="no-print mt-6 grid gap-6 lg:grid-cols-2">
          <Card title="Éléments variables du mois">
            {items.length === 0 ? <p className="text-sm text-muted">Aucun.</p> : (
              <ul className="mb-3 space-y-2 text-sm">{items.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 wrap-anywhere">{i.label} <span className="text-muted">({ITEM_KIND[i.kind].split(" (")[0]})</span></span>
                  <span className="flex items-center gap-2"><b className="tabular-nums">{fcfa(i.amount)}</b><form action={removePayItem.bind(null, id, i.id)}><Button variant="ghost">Retirer</Button></form></span></li>))}</ul>)}
            <form action={addPayItem.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Nature"><Select name="kind" defaultValue="gain">{Object.entries(ITEM_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
              <Field label="Montant (FCFA)"><Input name="amount" inputMode="numeric" required /></Field>
              <Field label="Libellé" className="sm:col-span-2"><Input name="label" required placeholder="Ex. 4 gardes de nuit" /></Field>
              <Button data-add-item>Ajouter et recalculer</Button>
            </form>
          </Card>
          <Card title="Recalcul">
            <p className="mb-3 text-sm text-muted">Après une modification du dossier de l&apos;agent (salaire, situation familiale, absence sans solde), recalculez le bulletin.</p>
            <form action={recomputeSlip.bind(null, id)}><Button variant="secondary">Recalculer ce bulletin</Button></form>
          </Card>
        </div>)}
    </div>
  );
}
