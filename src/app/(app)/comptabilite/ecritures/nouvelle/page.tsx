import { Button, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";
import { loadJournals } from "@/lib/accounting";
import { AccountingNav } from "../../nav";
import { createEntry } from "../../actions";

export const metadata = { title: "Saisir une écriture" };
const ROWS = 6;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ACCOUNTING);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: accs }, { data: deps }, journals] = await Promise.all([
    supabase.from("accounts").select("number, label").eq("active", true).order("number"),
    supabase.from("departments").select("id, code, name").order("sort").order("name"),
    loadJournals(supabase),
  ]);
  return (
    <>
      <PageHeader title="Saisir une écriture" subtitle="Opérations diverses : salaires, amortissements, virements internes, régularisations…" />
      <AccountingNav current="/comptabilite/ecritures" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <datalist id="accounts">{(accs ?? []).map((a) => <option key={a.number} value={`${a.number} ${a.label}`} />)}</datalist>
      <form action={createEntry}>
        <Card className="mb-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Journal"><Select name="journal" defaultValue="OD">{journals.map((j) => <option key={j.code} value={j.code}>{j.code} — {j.label}</option>)}</Select></Field>
            <Field label="Date"><Input type="date" name="entry_date" defaultValue={todayISO()} required /></Field>
            <Field label="Libellé"><Input name="label" required placeholder="Ex. Salaires d'octobre" /></Field>
          </div>
        </Card>
        <Card title="Lignes" className="mb-4">
          <div className="hidden gap-2 text-xs font-semibold uppercase text-muted sm:grid sm:grid-cols-[2fr_2fr_2fr_1fr_1fr]"><span>Compte</span><span>Libellé de la ligne</span><span>Service (analytique)</span><span>Débit</span><span>Crédit</span></div>
          {Array.from({ length: ROWS }, (_, i) => (
            <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[2fr_2fr_2fr_1fr_1fr]">
              <Input name={`account_${i}`} list="accounts" placeholder="Compte" aria-label={`Compte ligne ${i + 1}`} />
              <Input name={`line_label_${i}`} aria-label={`Libellé ligne ${i + 1}`} />
              <Select name={`department_${i}`} aria-label={`Service ligne ${i + 1}`} defaultValue=""><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</Select>
              <Input name={`debit_${i}`} inputMode="numeric" placeholder="0" aria-label={`Débit ligne ${i + 1}`} />
              <Input name={`credit_${i}`} inputMode="numeric" placeholder="0" aria-label={`Crédit ligne ${i + 1}`} />
            </div>))}
          <p className="mt-3 text-xs text-muted">Le total des débits doit égaler celui des crédits. L’écriture est validée et numérotée à l’enregistrement ; elle ne pourra ensuite être corrigée que par contre-passation.</p>
        </Card>
        <Button data-save>Enregistrer et valider</Button>
      </form>
    </>
  );
}
