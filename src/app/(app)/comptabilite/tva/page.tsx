import { Button, Card, Field, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { monthLabel } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { addVatRate, removeVatRate, saveVatSettings } from "../tva-actions";

export const metadata = { title: "TVA" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const mois = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois : new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 7);
  const du = `${mois}-01`, au = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data: s }, { data: rates }, { data: sum }] = await Promise.all([
    supabase.from("vat_settings").select("enabled, regime, nif").maybeSingle(),
    supabase.from("vat_rates").select("id, label, rate").eq("active", true).order("rate"),
    supabase.rpc("vat_summary", { p_du: du, p_au: au }),
  ]);
  const rows = (sum ?? []) as { account: string; label: string | null; debit: number; credit: number }[];
  const collected = rows.filter((r) => r.account.startsWith("443")).reduce((t, r) => t + Number(r.credit) - Number(r.debit), 0);
  const deductible = rows.filter((r) => r.account.startsWith("445")).reduce((t, r) => t + Number(r.debit) - Number(r.credit), 0);
  const net = collected - deductible;
  const edit = can(staff, ACCOUNTING);
  return (
    <>
      <PageHeader title="TVA" subtitle="Paramètres de l'établissement et état mensuel : TVA facturée, TVA récupérable, TVA due ou crédit de TVA" actions={<PrintButton />} />
      <AccountingNav current="/comptabilite/tva" />
      {sp.ok && <Notice tone="ok">Paramètres enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {!s?.enabled && <Notice tone="info">La TVA est désactivée : les prestations de soins sont en principe exonérées. Activez-la seulement si votre établissement est assujetti pour une partie de ses activités, après avis de votre conseil fiscal. Aucun taux n&apos;est fixé d&apos;avance : saisissez ceux qui s&apos;appliquent à vous.</Notice>}
      {edit && (
        <Card title="Paramètres" className="mb-6 print:hidden">
          <form action={saveVatSettings} className="grid gap-3 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-end" data-form-tva>
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="enabled" defaultChecked={s?.enabled ?? false} /> Établissement assujetti</label>
            <Field label="Régime d'imposition"><Input name="regime" defaultValue={s?.regime ?? ""} placeholder="ex. réel normal" /></Field>
            <Field label="Numéro d'identification fiscale"><Input name="nif" defaultValue={s?.nif ?? ""} /></Field>
            <Button variant="secondary">Enregistrer</Button>
          </form>
          <p className="mt-2 text-xs text-muted">À l&apos;activation, les comptes de TVA du plan SYSCOHADA (4431, 4432, 4441, 4449, 4451, 4452, 4454) sont ajoutés au plan comptable s&apos;ils n&apos;y sont pas.</p>
          <div className="mt-4">
            <div className="mb-2 text-sm font-semibold">Taux applicables</div>
            {(rates ?? []).length === 0 && <p className="text-sm text-muted">Aucun taux saisi.</p>}
            <ul className="mb-2 text-sm" data-taux>{(rates ?? []).map((r) => <li key={r.id} className="flex items-center gap-2">{r.label} : {Number(r.rate).toLocaleString("fr-FR")} %<form action={removeVatRate.bind(null, r.id)}><button className="text-xs text-danger underline">Retirer</button></form></li>)}</ul>
            <form action={addVatRate} className="flex flex-wrap items-end gap-2"><Field label="Libellé"><Input name="label" placeholder="Taux normal" /></Field><Field label="Taux (%)"><Input name="rate" inputMode="decimal" className="w-24" /></Field><Button variant="secondary">Ajouter</Button></form>
          </div>
        </Card>)}
      <form className="mb-4 flex items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={mois} className="rounded-lg border border-line px-3 py-2" /></label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button>
      </form>
      <h2 className="mb-3 text-lg font-bold">État de TVA — {monthLabel(du)}</h2>
      <div className="mb-4 grid gap-4 sm:grid-cols-3" data-tva-etat>
        <Stat label="TVA facturée (443)" value={fcfa(collected)} /><Stat label="TVA récupérable (445)" value={fcfa(deductible)} />
        <Stat label={net >= 0 ? "TVA due" : "Crédit de TVA"} value={fcfa(Math.abs(net))} hint={net >= 0 ? "à reverser (compte 4441)" : "à reporter (compte 4449)"} />
      </div>
      <Table head={["Compte", "Intitulé", "Débit", "Crédit"]} empty="Aucun mouvement sur les comptes de TVA ce mois-ci.">
        {rows.map((r) => <tr key={r.account}><Td>{r.account}</Td><Td>{r.label}</Td><Td className="text-right tabular-nums">{fcfa(r.debit)}</Td><Td className="text-right tabular-nums">{fcfa(r.credit)}</Td></tr>)}
      </Table>
      <p className="mt-3 text-xs text-muted">Cet état reprend les écritures validées sur les comptes 443 et 445. Il aide à préparer la déclaration ; il ne la remplace pas.</p>
    </>
  );
}
