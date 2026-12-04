import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { loadJournals, monthLabel } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { addDraftEntry, deleteDraftEntry, validateDraft } from "../journal-actions";

export const metadata = { title: "Saisie par journal" };
const ROWS = 6;
type Line = { account: string; label: string | null; debit: number; credit: number };
type Entry = { id: string; number: string | null; entry_date: string; label: string; status: string; entry_lines: Line[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const journals = await loadJournals(supabase);
  const journal = journals.find((j) => j.code === sp.journal) ?? journals.find((j) => j.code === "OD") ?? journals[0];
  const mois = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois : new Date().toISOString().slice(0, 7);
  const start = `${mois}-01`;
  const end = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 1)).toISOString().slice(0, 10);
  const [{ data }, { data: accs }, { data: deps }, { data: closed }] = await Promise.all([
    supabase.from("journal_entries").select("id, number, entry_date, label, status, entry_lines(account, label, debit, credit)")
      .eq("journal", journal.code).gte("entry_date", start).lt("entry_date", end).order("entry_date").order("number").limit(1000),
    supabase.from("accounts").select("number, label").eq("active", true).order("number"),
    supabase.from("departments").select("id, code, name").order("sort").order("name"),
    supabase.from("fiscal_periods").select("closed_at").eq("month", start).maybeSingle(),
  ]);
  const { data: tiers } = await supabase.from("third_parties").select("code, name").eq("active", true).neq("kind", "patient").order("name").limit(2000);
  const entries = (data ?? []) as unknown as Entry[];
  const sum = (es: Entry[], k: "debit" | "credit") => es.reduce((s, e) => s + e.entry_lines.reduce((t, l) => t + Number(l[k]), 0), 0);
  const drafts = entries.filter((e) => e.status === "brouillon");
  const edit = can(staff, ACCOUNTING) && !closed?.closed_at;
  const label = new Map((accs ?? []).map((a) => [a.number, a.label]));
  return (
    <>
      <PageHeader title="Saisie par journal" subtitle="Saisie au kilomètre dans un journal et un mois : les écritures restent au brouillard, modifiables, jusqu'à leur validation qui les numérote définitivement" />
      <AccountingNav current="/comptabilite/saisie" />
      <form className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1 text-sm font-medium">Journal
          <select name="journal" defaultValue={journal.code} className="rounded-lg border border-line px-3 py-2">{journals.map((j) => <option key={j.code} value={j.code}>{j.code} — {j.label}</option>)}</select></label>
        <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={mois} className="rounded-lg border border-line px-3 py-2" /></label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Ouvrir</button>
      </form>
      {sp.ok === "ajoutee" && <Notice tone="ok">Écriture ajoutée au brouillard.</Notice>}
      {sp.ok === "supprimee" && <Notice tone="ok">Écriture du brouillard supprimée.</Notice>}
      {sp.validees && <Notice tone={Number(sp.refusees) ? "warn" : "ok"}>{sp.validees} écriture(s) validée(s) et numérotée(s).{Number(sp.refusees) ? ` ${sp.refusees} écriture(s) déséquilibrée(s) restent au brouillard.` : ""}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {closed?.closed_at && <Notice tone="warn">{monthLabel(start)} est clos : consultation seulement.</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm" data-saisie-totaux>
        <Badge tone="info">{journal.code} · {monthLabel(start)}</Badge>
        <span>{entries.length} écriture(s)</span><span>Débit {fcfa(sum(entries, "debit"))}</span><span>Crédit {fcfa(sum(entries, "credit"))}</span>
        {drafts.length > 0 && <Badge tone="warn">{drafts.length} au brouillard</Badge>}
        {edit && drafts.length > 0 && <form action={validateDraft.bind(null, journal.code, mois)}><Button variant="secondary" data-valider-brouillard>Valider le brouillard</Button></form>}
      </div>
      <div className="mb-6 overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
        <table className="w-full text-sm" data-saisie-lignes>
          <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-3 py-2">Date</th><th className="px-3 py-2">N°</th><th className="px-3 py-2">Compte</th><th className="px-3 py-2">Libellé</th><th className="px-3 py-2 text-right">Débit</th><th className="px-3 py-2 text-right">Crédit</th><th /></tr></thead>
          <tbody>
            {entries.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-muted">Aucune écriture dans ce journal pour le mois.</td></tr>}
            {entries.map((e) => e.entry_lines.map((l, i) => (
              <tr key={e.id + i} className={i === 0 ? "border-t border-line" : ""} data-brouillard={e.status === "brouillon" ? "" : undefined}>
                <td className="px-3 py-1">{i === 0 ? dateFr(e.entry_date) : ""}</td>
                <td className="px-3 py-1">{i === 0 ? (e.number ? <Link className="text-primary" href={`/comptabilite/ecritures/${e.id}`}>{e.number}</Link> : <Badge tone="warn">Brouillard</Badge>) : ""}</td>
                <td className="px-3 py-1" title={label.get(l.account)}>{l.account}</td>
                <td className="px-3 py-1">{l.label ?? e.label}</td>
                <td className="px-3 py-1 text-right tabular-nums">{l.debit ? fcfa(l.debit) : ""}</td>
                <td className="px-3 py-1 text-right tabular-nums">{l.credit ? fcfa(l.credit) : ""}</td>
                <td className="px-3 py-1">{i === 0 && e.status === "brouillon" && edit && <form action={deleteDraftEntry.bind(null, e.id, journal.code, mois)}><button className="text-xs text-danger underline">Supprimer</button></form>}</td>
              </tr>)))}
          </tbody>
        </table>
      </div>
      {edit && (
        <Card title={`Nouvelle écriture — journal ${journal.code}`}>
          <span id="saisie" />
          <datalist id="accounts">{(accs ?? []).map((a) => <option key={a.number} value={`${a.number} ${a.label}`} />)}</datalist>
          <datalist id="tiers">{(tiers ?? []).map((t) => <option key={t.code} value={`${t.code} ${t.name}`} />)}</datalist>
          <form action={addDraftEntry} data-form-saisie>
            <input type="hidden" name="journal" value={journal.code} /><input type="hidden" name="mois" value={mois} />
            <div className="grid gap-3 sm:grid-cols-[10rem_10rem_1fr]">
              <Field label="Date"><Input type="date" name="entry_date" required min={start} max={new Date(Date.parse(end) - 864e5).toISOString().slice(0, 10)} /></Field>
              <Field label="N° de pièce"><Input name="piece" placeholder="FAC-1024" /></Field>
              <Field label="Libellé"><Input name="label" required placeholder="Ex. Loyer de décembre" /></Field>
            </div>
            <div className="mt-3 hidden gap-2 text-xs font-semibold text-muted sm:grid sm:grid-cols-[2fr_2fr_2fr_2fr_1fr_1fr]"><span>Compte</span><span>Tiers (classe 4)</span><span>Libellé de la ligne</span><span>Service (analytique)</span><span>Débit</span><span>Crédit</span></div>
            {Array.from({ length: ROWS }, (_, i) => (
              <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[2fr_2fr_2fr_2fr_1fr_1fr]">
                <Input name={`account_${i}`} list="accounts" placeholder="Compte" aria-label={`Compte ligne ${i + 1}`} />
                <Input name={`tiers_${i}`} list="tiers" placeholder="Tiers" aria-label={`Tiers ligne ${i + 1}`} />
                <Input name={`line_label_${i}`} aria-label={`Libellé ligne ${i + 1}`} />
                <Select name={`department_${i}`} aria-label={`Service ligne ${i + 1}`} defaultValue=""><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</Select>
                <Input name={`debit_${i}`} inputMode="numeric" placeholder="0" aria-label={`Débit ligne ${i + 1}`} />
                <Input name={`credit_${i}`} inputMode="numeric" placeholder="0" aria-label={`Crédit ligne ${i + 1}`} />
              </div>))}
            <p className="mt-3 text-xs text-muted">{journal.counterpart_account ? `Journal à contrepartie automatique : saisissez seulement les lignes de charges ou de produits, la ligne ${journal.counterpart_account} est ajoutée pour équilibrer.` : "Le total des débits doit égaler celui des crédits pour pouvoir valider."} L’écriture reste au brouillard jusqu’à la validation.</p>
            <Button className="mt-3" data-save>Ajouter au brouillard</Button>
          </form>
        </Card>)}
    </>
  );
}
