import Link from "next/link";
import { LinkButton, Notice, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { loadJournals, period } from "@/lib/accounting";
import { criteria, searchLines } from "@/lib/interrogation";
import { AccountingNav } from "../nav";

export const metadata = { title: "Interrogation des écritures" };
const inp = "rounded-lg border border-line px-3 py-2";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const { du, au } = period({ du: sp.du ?? `${new Date().getFullYear()}-01-01`, au: sp.au });
  const c = criteria(sp, du, au);
  const asked = Boolean(c.compte || c.tiers || c.journal || c.min !== undefined || c.max !== undefined || c.texte || c.statut || c.lettrage || c.service || c.sens);
  const supabase = await createClient();
  const [journals, { data: deps }, res] = await Promise.all([
    loadJournals(supabase, true),
    supabase.from("departments").select("id, code, name").order("sort").order("name"),
    asked ? searchLines(supabase, c) : Promise.resolve({ lines: [], truncated: false, tiersUnknown: false }),
  ]);
  const D = res.lines.reduce((s, l) => s + Number(l.debit), 0), C = res.lines.reduce((s, l) => s + Number(l.credit), 0);
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
  return (
    <>
      <PageHeader title="Interrogation des écritures" subtitle="Retrouvez n'importe quelle ligne : par compte, tiers, journal, période, montant, libellé ou n° de pièce, lettrage, service — avec les cumuls" />
      <AccountingNav current="/comptabilite/interrogation" />
      <form className="mb-4 grid gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm sm:grid-cols-4 print:hidden" data-form-interrogation>
        <label className="flex flex-col gap-1 font-medium">Du<input type="date" name="du" defaultValue={du} className={inp} /></label>
        <label className="flex flex-col gap-1 font-medium">Au<input type="date" name="au" defaultValue={au} className={inp} /></label>
        <label className="flex flex-col gap-1 font-medium">Compte (racine)<input name="compte" defaultValue={sp.compte ?? ""} placeholder="ex. 6 ou 4111" className={inp} /></label>
        <label className="flex flex-col gap-1 font-medium">Code tiers<input name="tiers" defaultValue={sp.tiers ?? ""} placeholder="ex. F00012" className={inp} /></label>
        <label className="flex flex-col gap-1 font-medium">Journal<select name="journal" defaultValue={sp.journal ?? ""} className={inp}><option value="">Tous</option>{journals.map((j) => <option key={j.code} value={j.code}>{j.code} — {j.label}</option>)}</select></label>
        <label className="flex flex-col gap-1 font-medium">Libellé ou n° de pièce contient<input name="texte" defaultValue={sp.texte ?? ""} className={inp} /></label>
        <label className="flex flex-col gap-1 font-medium">Montant minimum<input name="min" inputMode="numeric" defaultValue={sp.min ?? ""} className={inp} /></label>
        <label className="flex flex-col gap-1 font-medium">Montant maximum<input name="max" inputMode="numeric" defaultValue={sp.max ?? ""} className={inp} /></label>
        <label className="flex flex-col gap-1 font-medium">Sens<select name="sens" defaultValue={sp.sens ?? ""} className={inp}><option value="">Débit et crédit</option><option value="debit">Débit</option><option value="credit">Crédit</option></select></label>
        <label className="flex flex-col gap-1 font-medium">État<select name="statut" defaultValue={sp.statut ?? ""} className={inp}><option value="">Toutes</option><option value="validee">Validées</option><option value="brouillon">Brouillard</option></select></label>
        <label className="flex flex-col gap-1 font-medium">Lettrage<select name="lettrage" defaultValue={sp.lettrage ?? ""} className={inp}><option value="">Indifférent</option><option value="oui">Lettrées</option><option value="non">Non lettrées</option></select></label>
        <label className="flex flex-col gap-1 font-medium">Service<select name="service" defaultValue={sp.service ?? ""} className={inp}><option value="">Tous</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</select></label>
        <div className="flex items-end gap-2 sm:col-span-4"><button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Rechercher</button><Link href="/comptabilite/interrogation" className="px-2 py-2 text-primary">Effacer</Link>
          {asked && res.lines.length > 0 && <LinkButton prefetch={false} variant="secondary" href={`/comptabilite/interrogation/export?${qs}`}>Exporter vers Excel</LinkButton>}</div>
      </form>
      {!asked && <Notice tone="info">Choisissez au moins un critère en plus de la période.</Notice>}
      {res.tiersUnknown && <Notice tone="warn">Aucun tiers ne porte le code « {c.tiers} ».</Notice>}
      {res.truncated && <Notice tone="warn">Plus de 2 000 lignes : seules les 2 000 premières sont affichées. Précisez la recherche.</Notice>}
      {asked && (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-4" data-cumuls>
            <Stat label="Lignes trouvées" value={res.lines.length.toLocaleString("fr-FR")} />
            <Stat label="Cumul débit" value={fcfa(D)} /><Stat label="Cumul crédit" value={fcfa(C)} />
            <Stat label="Solde" value={fcfa(D - C)} hint={D - C > 0 ? "débiteur" : D - C < 0 ? "créditeur" : "nul"} />
          </div>
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
            <table className="w-full text-sm" data-resultats>
              <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-3 py-2">Date</th><th className="px-3 py-2">Écriture</th><th className="px-3 py-2">Jnl</th><th className="px-3 py-2">Compte</th><th className="px-3 py-2">Libellé</th><th className="px-3 py-2">Tiers</th><th className="px-3 py-2">Service</th><th className="px-3 py-2">Let.</th><th className="px-3 py-2 text-right">Débit</th><th className="px-3 py-2 text-right">Crédit</th></tr></thead>
              <tbody>
                {res.lines.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-muted">Aucune ligne ne correspond.</td></tr>}
                {res.lines.map((l) => (
                  <tr key={l.id} className="border-t border-line">
                    <td className="px-3 py-1">{dateFr(l.entry.entry_date)}</td>
                    <td className="px-3 py-1"><Link className="text-primary" href={`/comptabilite/ecritures/${l.entry.id}`}>{l.entry.number ?? "brouillard"}</Link></td>
                    <td className="px-3 py-1">{l.entry.journal}</td><td className="px-3 py-1">{l.account}</td>
                    <td className="px-3 py-1">{l.entry.label}{l.label && !l.entry.label.includes(l.label) ? ` — ${l.label}` : ""}</td>
                    <td className="px-3 py-1">{l.partner ?? ""}</td><td className="px-3 py-1 text-xs">{l.department?.code ?? ""}</td><td className="px-3 py-1 font-mono text-xs">{l.lettrage ?? ""}</td>
                    <td className="px-3 py-1 text-right tabular-nums">{l.debit ? fcfa(l.debit) : ""}</td><td className="px-3 py-1 text-right tabular-nums">{l.credit ? fcfa(l.credit) : ""}</td>
                  </tr>))}
              </tbody>
            </table>
          </div>
        </>)}
    </>
  );
}
