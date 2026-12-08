import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { AccountingNav } from "../nav";
import { deleteBudgetLine, saveBudgetLine } from "../finance-actions";

export const metadata = { title: "Budget" };
const NATURES: [string, string][] = [["601", "Achats de médicaments"], ["602", "Achats de consommables médicaux"], ["60", "Achats (tous)"], ["61", "Transports"], ["62", "Services extérieurs A (loyers, entretien, assurances)"],
  ["63", "Services extérieurs B (honoraires, télécom)"], ["64", "Impôts et taxes"], ["65", "Autres charges"], ["66", "Charges de personnel"], ["68", "Dotations aux amortissements"]];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "comptable"]);
  const sp = await searchParams;
  const year = /^\d{4}$/.test(sp.annee ?? "") ? Number(sp.annee) : new Date().getFullYear();
  const supabase = await createClient();
  const [{ data: rows, error }, { data: deps }, { data: recruitment, error: recruitmentError }] = await Promise.all([
    supabase.rpc("budget_execution", { p_year: year }),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.rpc("budget_recruitment_forecast", { p_year: year }),
  ]);
  type L = { line_id: string; label: string; account_prefix: string; department_id: string | null; budget: number; engaged: number; realized: number };
  const list = (rows ?? []) as L[];
  const tot = list.reduce((t, l) => ({ b: t.b + Number(l.budget), e: t.e + Number(l.engaged), r: t.r + Number(l.realized) }), { b: 0, e: 0, r: 0 });
  const pct = (x: number, b: number) => (b ? Math.round((100 * x) / b) : 0);
  const edit = can(staff, ["admin", "direction"]);
  const elapsed = year === new Date().getFullYear() ? Math.round((100 * (Date.now() - Date.UTC(year, 0, 1))) / (365 * 86400000)) : year < new Date().getFullYear() ? 100 : 0;
  return (
    <>
      <PageHeader title="Budget" subtitle={`Exécution budgétaire ${year} : budget voté, engagé (commandes non facturées) et réalisé (écritures validées)`} />
      <AccountingNav current="/comptabilite/budget" />
      {(sp.erreur || error) && <Notice tone="danger">{sp.erreur ?? error?.message}</Notice>}
      {sp.ok && <Notice tone="ok">Ligne budgétaire enregistrée.</Notice>}
      <form className="mb-4 flex items-end gap-2 text-sm"><Field label="Exercice"><Input name="annee" type="number" defaultValue={year} className="w-28" /></Field><Submit variant="secondary">Afficher</Submit></form>
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Budget voté" value={fcfa(tot.b)} />
        <Stat label="Engagé" value={fcfa(tot.e)} hint={`${pct(tot.e, tot.b)} %`} />
        <Stat label="Réalisé" value={fcfa(tot.r)} hint={`${pct(tot.r, tot.b)} % — ${elapsed} % de l'année écoulée`} />
        <Stat label="Disponible" value={fcfa(tot.b - tot.e - tot.r)} />
      </div>
      <Card title="Prévision des recrutements ouverts" className="mb-6">
        {recruitmentError ? <Notice tone="danger">Les prévisions RH sont indisponibles.</Notice> : (
          <>
            <p className="mb-3 text-sm text-muted">Les prévisions saisies par les RH servent aux arbitrages. Les engagements et les dépenses réalisées figurent dans l’exécution budgétaire.</p>
            <Table head={["Service", "Postes", "Coût prévisionnel"]} empty="Aucun poste ouvert chiffré pour cet exercice.">
              {((recruitment ?? []) as { department_id: string | null; department_name: string; positions: number; projected_cost: number }[]).map((row) => (
                <tr key={row.department_id ?? "sans-service"}>
                  <Td>{row.department_name}</Td><Td>{row.positions}</Td><Td>{fcfa(row.projected_cost)}</Td>
                </tr>
              ))}
            </Table>
          </>
        )}
      </Card>
      <Card title="Lignes budgétaires" className="mb-6">
        <Table head={["Nature (compte)", "Service", "Budget", "Engagé", "Réalisé", "Consommé", "Disponible", ""]} empty="Aucune ligne : saisissez le budget voté ci-dessous.">
          {list.map((l) => {
            const used = pct(Number(l.engaged) + Number(l.realized), Number(l.budget));
            return (
              <tr key={l.line_id} data-ligne={l.account_prefix}>
                <Td><b>{l.label}</b> <span className="font-mono text-xs text-muted">{l.account_prefix}…</span></Td>
                <Td className="text-sm">{deps?.find((d) => d.id === l.department_id)?.name ?? "Tous"}</Td>
                <Td className="tabular-nums">{fcfa(l.budget)}</Td><Td className="tabular-nums">{fcfa(l.engaged)}</Td><Td className="tabular-nums">{fcfa(l.realized)}</Td>
                <Td><Badge tone={used > 100 ? "danger" : used >= 90 ? "warn" : "ok"}>{used} %</Badge></Td>
                <Td className={`tabular-nums ${Number(l.budget) - Number(l.engaged) - Number(l.realized) < 0 ? "font-semibold text-danger" : ""}`}>{fcfa(Number(l.budget) - Number(l.engaged) - Number(l.realized))}</Td>
                <Td>{edit && <form action={deleteBudgetLine.bind(null, year, l.line_id)}><Submit variant="ghost" className="px-2 py-1 text-xs">Retirer</Submit></form>}</Td>
              </tr>
            );
          })}
        </Table>
        <p className="mt-2 text-xs text-muted">Le réalisé suit les écritures comptables validées : générez les écritures en attente pour le tenir à jour. Au-delà de 90 % consommé, la ligne passe en alerte.</p>
      </Card>
      {edit && (
        <Card title="Saisir ou modifier une ligne">
          <form action={saveBudgetLine.bind(null, year)} className="flex flex-wrap items-end gap-3">
            <Field label="Nature"><Select name="account_prefix" defaultValue="601">{NATURES.map(([k, l]) => <option key={k} value={k}>{k} — {l}</option>)}</Select></Field>
            <Field label="Libellé"><Input name="label" placeholder="Médicaments" /></Field>
            <Field label="Service (facultatif)"><Select name="department_id" defaultValue=""><option value="">Tous les services</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Montant voté (FCFA)"><Input name="amount" type="number" min={0} required /></Field>
            <Submit>Enregistrer</Submit>
          </form>
        </Card>
      )}
    </>
  );
}
