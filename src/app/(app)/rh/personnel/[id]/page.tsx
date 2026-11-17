import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fcfa, todayISO } from "@/lib/format";
import { HR, HR_VIEW } from "@/lib/types";
import { CONTRACT, EMP_STATUS, LEAVE_KIND, LEAVE_STATUS, MARITAL, PAY_MODE, RUN_STATUS, monthFr, type Balance } from "@/lib/hr";
import { HrNav } from "../../nav";
import { requestLeave, setEmployeeStatus } from "../../actions";

export const metadata = { title: "Dossier de l'agent" };
const OK: Record<string, string> = { cree: "Dossier créé.", maj: "Dossier mis à jour.", statut: "Statut modifié.", conge: "Absence enregistrée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(HR_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("employees").select("*, department:departments(code, name), profile:profiles!employees_profile_id_fkey(full_name, email)").eq("id", id).maybeSingle();
  if (!e) notFound();
  const [{ data: bal }, { data: leaves }, { data: slips }] = await Promise.all([
    supabase.rpc("leave_balance", { p_employee: id }),
    supabase.from("leaves").select("id, kind, start_date, end_date, days, status, reason").eq("employee_id", id).order("start_date", { ascending: false }).limit(50),
    supabase.from("payslips").select("id, gross, net, run:pay_runs(month, status)").eq("employee_id", id).limit(36),
  ]);
  const b = (bal ?? { acquis: 0, pris: 0, en_attente: 0 }) as Balance;
  const dep = e.department as { code: string | null; name: string } | null;
  const prof = e.profile as { full_name: string; email: string } | null;
  const hr = can(staff, HR);
  const slipList = ((slips ?? []) as unknown as { id: string; gross: number; net: number; run: { month: string; status: string } }[]).sort((a, c) => c.run.month.localeCompare(a.run.month));
  const back = `/rh/personnel/${id}`;
  return (
    <>
      <PageHeader title={`${e.last_name.toUpperCase()} ${e.first_name}`} subtitle={`${e.matricule} · ${e.job_title}${dep ? ` · ${dep.name}` : ""}`}
        actions={hr ? <LinkButton variant="secondary" href={`${back}/modifier`}>Modifier</LinkButton> : undefined} />
      <HrNav current="/rh/personnel" />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Statut" value={<Badge tone={EMP_STATUS[e.status]?.tone}>{EMP_STATUS[e.status]?.label}</Badge>} hint={e.exit_date ? `sorti le ${dateFr(e.exit_date)}` : undefined} />
        <Stat label="Contrat" value={CONTRACT[e.contract_type]?.split(" (")[0]} hint={`depuis le ${dateFr(e.hire_date)}${e.contract_end ? ` · fin ${dateFr(e.contract_end)}` : ""}`} />
        <Stat label="Congés annuels disponibles" value={`${(b.acquis - b.pris).toFixed(1)} j`} hint={`acquis ${b.acquis} · pris ${b.pris} · en attente ${b.en_attente} (année en cours)`} />
        <Stat label="Salaire de base" value={e.base_salary ? fcfa(e.base_salary) : "—"} hint={e.is_cadre ? "cadre" : undefined} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Dossier">
          <dl className="grid gap-3 text-sm sm:grid-cols-2" data-dossier>
            <div><dt className="text-muted">Naissance</dt><dd>{e.birth_date ? `${dateFr(e.birth_date)} (${age(e.birth_date)} ans)` : "—"}{e.sex ? ` · ${e.sex === "F" ? "Femme" : "Homme"}` : ""}</dd></div>
            <div><dt className="text-muted">Contact</dt><dd>{[e.phone, e.email].filter(Boolean).join(" · ") || "—"}</dd></div>
            <div><dt className="text-muted">Catégorie</dt><dd>{e.category ?? "—"}</dd></div>
            <div><dt className="text-muted">Compte utilisateur</dt><dd>{prof ? `${prof.full_name} (${prof.email})` : "non rattaché"}</dd></div>
            <div><dt className="text-muted">Situation familiale</dt><dd>{MARITAL[e.marital_status]}, {e.children} enfant(s) · <b>{Number(e.tax_parts)} part(s)</b></dd></div>
            <div><dt className="text-muted">Paiement</dt><dd>{PAY_MODE[e.payment_method]}{e.payment_phone ? ` · ${e.payment_phone}` : ""}</dd></div>
            <div><dt className="text-muted">Indemnités</dt><dd>logement {fcfa(e.housing_allowance)} · transport {fcfa(e.transport_allowance)} · responsabilité {fcfa(e.responsibility_allowance)}</dd></div>
            <div><dt className="text-muted">IPRES · CSS</dt><dd>{e.ipres_number ?? "—"} · {e.css_number ?? "—"}</dd></div>
          </dl>
        </Card>
        {hr && (
          <div className="space-y-6">
            <Card title="Saisir une absence">
              <form action={requestLeave} className="grid gap-3">
                <input type="hidden" name="employee_id" value={id} /><input type="hidden" name="back" value={back} /><input type="hidden" name="approve" value="1" />
                <Field label="Type"><Select name="kind" defaultValue="annuel">{Object.entries(LEAVE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Du"><Input type="date" name="start_date" required /></Field>
                  <Field label="Au (inclus)"><Input type="date" name="end_date" required /></Field>
                </div>
                <Field label="Motif"><Input name="reason" /></Field>
                <Button data-add-leave>Enregistrer (approuvée)</Button>
              </form>
            </Card>
            <Card title="Statut">
              <form action={setEmployeeStatus.bind(null, id)} className="grid gap-3">
                <Field label="Statut"><Select name="status" defaultValue={e.status}>{Object.entries(EMP_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</Select></Field>
                <Field label="Date de sortie"><Input type="date" name="exit_date" defaultValue={e.exit_date ?? todayISO()} /></Field>
                <Field label="Motif de sortie"><Input name="exit_reason" defaultValue={e.exit_reason ?? ""} placeholder="Démission, fin de CDD, retraite…" /></Field>
                <Button variant="secondary">Changer le statut</Button>
              </form>
            </Card>
          </div>)}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 text-lg font-bold">Congés et absences</h2>
          <Table head={["Type", "Période", "Jours", "État"]} empty="Aucune absence.">
            {(leaves ?? []).map((l) => (
              <tr key={l.id}><Td>{LEAVE_KIND[l.kind]}{l.reason && <div className="text-xs text-muted">{l.reason}</div>}</Td>
                <Td>{dateFr(l.start_date)} → {dateFr(l.end_date)}</Td><Td>{Number(l.days)}</Td>
                <Td><Badge tone={LEAVE_STATUS[l.status]?.tone}>{LEAVE_STATUS[l.status]?.label}</Badge></Td></tr>))}
          </Table>
        </div>
        <div>
          <h2 className="mb-3 text-lg font-bold">Bulletins de paie</h2>
          <Table head={["Mois", "Brut", "Net", "Paie"]} empty="Aucun bulletin.">
            {slipList.map((s) => (
              <tr key={s.id}><Td><Link className="font-semibold text-primary" href={`/rh/paie/bulletin/${s.id}`}>{monthFr(s.run.month)}</Link></Td>
                <Td className="tabular-nums">{fcfa(s.gross)}</Td><Td className="tabular-nums">{fcfa(s.net)}</Td>
                <Td><Badge tone={RUN_STATUS[s.run.status]?.tone}>{RUN_STATUS[s.run.status]?.label}</Badge></Td></tr>))}
          </Table>
        </div>
      </div>
    </>
  );
}
