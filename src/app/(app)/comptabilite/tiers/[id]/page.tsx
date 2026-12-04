import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Stat } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { TIERS_KIND, period } from "@/lib/accounting";
import { AccountingNav, PeriodForm } from "../../nav";
import { updateTiers } from "../../tiers-actions";

export const metadata = { title: "Extrait de compte tiers" };
type L = { id: string; account: string; label: string | null; debit: number; credit: number; lettrage: string | null; entry: { id: string; number: string | null; journal: string; entry_date: string; label: string } };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const { id } = await params;
  const sp = await searchParams;
  const { du, au } = period({ du: sp.du ?? `${new Date().getFullYear()}-01-01`, au: sp.au });
  const supabase = await createClient();
  const { data: t } = await supabase.from("third_parties").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();
  const sel = "id, account, label, debit, credit, lettrage, entry:journal_entries!inner(id, number, journal, entry_date, label, status)";
  const [{ data: before }, { data: lines }] = await Promise.all([
    supabase.from("entry_lines").select("debit, credit, entry:journal_entries!inner(entry_date, status)").eq("third_party_id", id).eq("entry.status", "validee").lt("entry.entry_date", du).limit(20000),
    supabase.from("entry_lines").select(sel).eq("third_party_id", id).eq("entry.status", "validee").gte("entry.entry_date", du).lte("entry.entry_date", au).limit(5000),
  ]);
  const opening = ((before ?? []) as { debit: number; credit: number }[]).reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0);
  const rows = ((lines ?? []) as unknown as L[]).sort((a, b) => a.entry.entry_date.localeCompare(b.entry.entry_date) || (a.entry.number ?? "").localeCompare(b.entry.number ?? ""));
  let run = opening;
  const withRun = rows.map((l) => { run += Number(l.debit) - Number(l.credit); return { ...l, run }; });
  const D = rows.reduce((s, l) => s + Number(l.debit), 0), C = rows.reduce((s, l) => s + Number(l.credit), 0);
  const unlettered = rows.filter((l) => !l.lettrage).length;
  const due = (d: string) => new Date(Date.parse(d) + t.payment_terms_days * 864e5).toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title={`${t.code} — ${t.name}`} subtitle={`${TIERS_KIND[t.kind]} · compte collectif ${t.collective_account ?? "—"} · délai de paiement ${t.payment_terms_days} j${t.active ? "" : " · inactif"}`}
        actions={<><PrintButton /><Link className="text-sm text-primary print:hidden" href={`/comptabilite/tiers?type=${t.kind}`}>← Comptes de tiers</Link></>} />
      <AccountingNav current="/comptabilite/tiers" />
      {sp.ok && <Notice tone="ok">{sp.ok === "cree" ? "Tiers créé." : "Fiche mise à jour."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <PeriodForm du={du} au={au} />
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-tiers-stats>
        <Stat label="Solde d'ouverture" value={fcfa(opening)} hint={`au ${dateFr(du)}`} />
        <Stat label="Débit de la période" value={fcfa(D)} /><Stat label="Crédit de la période" value={fcfa(C)} />
        <Stat label="Solde" value={fcfa(opening + D - C)} hint={opening + D - C > 0 ? "débiteur (le tiers doit)" : opening + D - C < 0 ? "créditeur (dû au tiers)" : "soldé"} />
      </div>
      <h2 className="mb-2 text-base font-semibold">Extrait de compte du {dateFr(du)} au {dateFr(au)} {unlettered > 0 && <Badge tone="warn">{unlettered} ligne(s) non lettrée(s)</Badge>}</h2>
      <div className="mb-6 overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
        <table className="w-full text-sm" data-extrait>
          <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-3 py-2">Date</th><th className="px-3 py-2">Pièce</th><th className="px-3 py-2">Jnl</th><th className="px-3 py-2">Libellé</th><th className="px-3 py-2">Échéance</th><th className="px-3 py-2">Lettrage</th><th className="px-3 py-2 text-right">Débit</th><th className="px-3 py-2 text-right">Crédit</th><th className="px-3 py-2 text-right">Solde</th></tr></thead>
          <tbody>
            <tr className="text-muted"><td className="px-3 py-1" colSpan={8}>Solde d&apos;ouverture</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(opening)}</td></tr>
            {withRun.map((l) => (
              <tr key={l.id} className="border-t border-line">
                <td className="px-3 py-1">{dateFr(l.entry.entry_date)}</td>
                <td className="px-3 py-1"><Link className="text-primary" href={`/comptabilite/ecritures/${l.entry.id}`}>{l.entry.number}</Link></td>
                <td className="px-3 py-1">{l.entry.journal}</td><td className="px-3 py-1">{l.entry.label}{l.label && !l.entry.label.includes(l.label) ? ` — ${l.label}` : ""}</td>
                <td className="px-3 py-1">{l.debit > 0 && !l.lettrage && t.kind !== "fournisseur" ? dateFr(due(l.entry.entry_date)) : l.credit > 0 && !l.lettrage && t.kind === "fournisseur" ? dateFr(due(l.entry.entry_date)) : ""}</td>
                <td className="px-3 py-1 font-mono text-xs">{l.lettrage ?? ""}</td>
                <td className="px-3 py-1 text-right tabular-nums">{l.debit ? fcfa(l.debit) : ""}</td><td className="px-3 py-1 text-right tabular-nums">{l.credit ? fcfa(l.credit) : ""}</td>
                <td className="px-3 py-1 text-right tabular-nums">{fcfa(l.run)}</td>
              </tr>))}
            <tr className="border-t-2 border-line font-semibold"><td className="px-3 py-1" colSpan={6}>Totaux et solde de clôture</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(D)}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(C)}</td><td className="px-3 py-1 text-right tabular-nums" data-solde-cloture>{fcfa(opening + D - C)}</td></tr>
          </tbody>
        </table>
      </div>
      {can(staff, ACCOUNTING) && (
        <Card title="Fiche du tiers" className="print:hidden">
          <form action={updateTiers.bind(null, id)} className="grid gap-3 sm:grid-cols-3">
            <Field label="NINEA"><Input name="ninea" defaultValue={t.ninea ?? ""} /></Field>
            <Field label="Téléphone"><Input name="phone" defaultValue={t.phone ?? ""} /></Field>
            <Field label="E-mail"><Input name="email" type="email" defaultValue={t.email ?? ""} /></Field>
            <Field label="Adresse" className="sm:col-span-2"><Input name="address" defaultValue={t.address ?? ""} /></Field>
            <Field label="Délai de paiement (jours)"><Input name="payment_terms_days" inputMode="numeric" defaultValue={String(t.payment_terms_days)} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={t.active} /> Tiers actif</label>
            <div><Button variant="secondary">Enregistrer</Button></div>
          </form>
        </Card>)}
    </>
  );
}
