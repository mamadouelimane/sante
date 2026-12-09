import { can } from "@/lib/session";
import Link from "next/link";
import { clockMe } from "../rh/pointage/actions";
import { Badge, Button, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { CONTRACT, LEAVE_KIND, LEAVE_STATUS, monthFr, type Balance } from "@/lib/hr";
import { cancelLeave, requestLeave } from "../rh/actions";

export const metadata = { title: "Mon espace" };
const OK: Record<string, string> = { conge: "Demande envoyée aux ressources humaines.", annule: "Demande annulée." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("employees").select("id, matricule, job_title, contract_type, hire_date, contract_end, department:departments(name)").eq("profile_id", staff.id).maybeSingle();
  if (!e) return (
    <>
      <PageHeader title="Mon espace" subtitle={staff.full_name} actions={<>{can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton variant="secondary" href="/mon-espace/engagements">Mes engagements</LinkButton>}<LinkButton variant="secondary" href="/mon-espace/signature">Ma signature électronique</LinkButton></>} />
      <Notice tone="info">Votre compte n&apos;est pas encore rattaché à un dossier du personnel. Les ressources humaines doivent le faire pour que vous puissiez demander vos congés et consulter vos bulletins.</Notice>
    </>);
  const [{ data: bal }, { data: leaves }, { data: slips }] = await Promise.all([
    supabase.rpc("leave_balance", { p_employee: e.id }),
    supabase.from("leaves").select("id, kind, start_date, end_date, days, status, decision_note").eq("employee_id", e.id).order("start_date", { ascending: false }).limit(30),
    supabase.from("payslips").select("id, net, run:pay_runs(month)").eq("employee_id", e.id).limit(36),
  ]);
  const b = (bal ?? { acquis: 0, pris: 0, en_attente: 0 }) as Balance;
  const list = ((slips ?? []) as unknown as { id: string; net: number; run: { month: string } }[]).sort((x, y) => y.run.month.localeCompare(x.run.month));
  return (
    <>
      <PageHeader title="Mon espace" subtitle={`${staff.full_name} · ${e.matricule} · ${e.job_title}`} actions={<><form action={clockMe}><Button data-pointer>Pointer (arrivée / départ)</Button></form>{can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton variant="secondary" href="/mon-espace/engagements">Mes engagements</LinkButton>}<LinkButton variant="secondary" href="/mon-espace/signature">Ma signature électronique</LinkButton></>} />
      {sp.pointage && <Notice tone="ok"><span data-pointage-fait>{sp.pointage === "arrivee" ? "Arrivée pointée." : "Départ pointé."}</span></Notice>}
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Congés annuels disponibles" value={`${(b.acquis - b.pris).toFixed(1)} j`} hint={`acquis ${b.acquis} · pris ${b.pris} · en attente ${b.en_attente}`} />
        <Stat label="Contrat" value={CONTRACT[e.contract_type]?.split(" (")[0]} hint={`depuis le ${dateFr(e.hire_date)}${e.contract_end ? ` · fin ${dateFr(e.contract_end)}` : ""}`} />
        <Stat label="Service" value={(e.department as unknown as { name: string } | null)?.name ?? "—"} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div>
            <h2 className="mb-3 text-lg font-bold">Mes congés et absences</h2>
            <Table head={["Type", "Période", "Jours", "État", ""]} empty="Aucune demande.">
              {(leaves ?? []).map((l) => (
                <tr key={l.id}><Td>{LEAVE_KIND[l.kind]}</Td><Td>{dateFr(l.start_date)} → {dateFr(l.end_date)}</Td><Td>{Number(l.days)}</Td>
                  <Td><Badge tone={LEAVE_STATUS[l.status]?.tone}>{LEAVE_STATUS[l.status]?.label}</Badge>{l.decision_note && <div className="text-xs text-muted">{l.decision_note}</div>}</Td>
                  <Td>{l.status === "demande" && <form action={cancelLeave.bind(null, l.id)}><input type="hidden" name="back" value="/mon-espace" /><Button variant="ghost">Annuler</Button></form>}</Td></tr>))}
            </Table>
          </div>
          <div>
            <h2 className="mb-3 text-lg font-bold">Mes bulletins de paie</h2>
            <Table head={["Mois", "Net payé"]} empty="Aucun bulletin disponible.">
              {list.map((s) => <tr key={s.id}><Td><Link className="font-semibold text-primary" href={`/rh/paie/bulletin/${s.id}`}>{monthFr(s.run.month)}</Link></Td><Td className="tabular-nums">{fcfa(s.net)}</Td></tr>)}
            </Table>
          </div>
        </div>
        <Card title="Demander un congé">
          <form action={requestLeave} className="grid gap-3">
            <input type="hidden" name="back" value="/mon-espace" />
            <Field label="Type"><Select name="kind" defaultValue="annuel">{Object.entries(LEAVE_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Du"><Input type="date" name="start_date" required /></Field>
            <Field label="Au (inclus)"><Input type="date" name="end_date" required /></Field>
            <Field label="Motif (facultatif)"><Input name="reason" /></Field>
            <Button data-request-leave>Envoyer la demande</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
