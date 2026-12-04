import Link from "next/link";
import { LinkButton, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { TIERS_KIND, loadJournals, period } from "@/lib/accounting";
import { EDITIONS, loadEdition } from "@/lib/editions";
import { AccountingNav } from "../nav";

export const metadata = { title: "Éditions comptables" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const key = EDITIONS[sp.edition ?? ""] ? sp.edition : "balance";
  const def = EDITIONS[key];
  const { du, au } = period({ du: sp.du ?? `${new Date().getFullYear()}-01-01`, au: sp.au });
  const p = { du, au, journal: sp.journal || undefined, type: sp.type || undefined, compte: /^\d{1,8}$/.test(sp.compte ?? "") ? sp.compte : undefined };
  const supabase = await createClient();
  const [r, journals, { data: clinic }] = await Promise.all([loadEdition(supabase, key, p), loadJournals(supabase, true), supabase.from("clinics").select("name").eq("id", staff.clinic_id).maybeSingle()]);
  const qs = new URLSearchParams(Object.entries({ edition: key, du, au, journal: p.journal, type: p.type, compte: p.compte }).filter(([, v]) => v) as [string, string][]);
  return (
    <>
      <PageHeader title="Éditions comptables" subtitle="Journaux, centralisateur, brouillard, balances et grands livres : à l'écran, imprimables en PDF et exportables vers Excel" />
      <AccountingNav current="/comptabilite/editions" />
      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <aside className="print:hidden" data-editions>
          {Object.entries(EDITIONS).map(([k, e]) => (
            <Link key={k} href={`/comptabilite/editions?edition=${k}&du=${du}&au=${au}`} data-edition={k}
              className={`mb-1 block rounded-lg px-3 py-2 text-sm ${k === key ? "bg-primary-soft font-semibold text-primary" : "hover:bg-primary-soft/50"}`}>
              {e.label}<span className="block text-xs font-normal text-muted">{e.summary}</span>
            </Link>))}
        </aside>
        <section>
          <form className="mb-4 flex flex-wrap items-end gap-3 print:hidden" data-edition-form>
            <input type="hidden" name="edition" value={key} />
            <label className="flex flex-col gap-1 text-sm font-medium">Du<input type="date" name="du" defaultValue={du} className="rounded-lg border border-line px-3 py-2" /></label>
            <label className="flex flex-col gap-1 text-sm font-medium">Au<input type="date" name="au" defaultValue={au} className="rounded-lg border border-line px-3 py-2" /></label>
            {def.params.includes("journal") && <label className="flex flex-col gap-1 text-sm font-medium">Journal
              <select name="journal" defaultValue={p.journal ?? ""} className="rounded-lg border border-line px-3 py-2"><option value="">Tous</option>{journals.map((j) => <option key={j.code} value={j.code}>{j.code} — {j.label}</option>)}</select></label>}
            {def.params.includes("type") && <label className="flex flex-col gap-1 text-sm font-medium">Tiers
              <select name="type" defaultValue={p.type ?? "fournisseur"} className="rounded-lg border border-line px-3 py-2">{Object.entries(TIERS_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
            {def.params.includes("compte") && <label className="flex flex-col gap-1 text-sm font-medium">Comptes commençant par<input name="compte" defaultValue={p.compte ?? ""} placeholder="ex. 6 ou 4111" className="w-40 rounded-lg border border-line px-3 py-2" /></label>}
            <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button>
            <PrintButton />
            <LinkButton prefetch={false} variant="secondary" href={`/comptabilite/editions/export?${qs}`} data-export>Exporter vers Excel</LinkButton>
          </form>
          {r && (
            <div data-edition-result={key}>
              <div className="mb-3">
                <div className="text-sm text-muted">{clinic?.name}</div>
                <h2 className="text-lg font-bold">{r.title}</h2>
                <div className="text-sm text-muted">Du {dateFr(du)} au {dateFr(au)} · édité le {dateFr(new Date())}</div>
              </div>
              {r.truncated && <Notice tone="warn">Édition limitée aux premiers éléments : réduisez la période pour tout voir.</Notice>}
              <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-line text-left text-xs text-muted">{r.columns.map((c, i) => <th key={c} className={`px-3 py-2 ${r.numeric.includes(i) ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
                  <tbody>
                    {r.rows.length === 0 && <tr><td colSpan={r.columns.length} className="px-3 py-6 text-center text-muted">Aucune donnée sur la période.</td></tr>}
                    {r.rows.slice(0, 3000).map((row, i) => (
                      <tr key={i} data-row-kind={row.kind} className={row.kind === "total" ? "border-t-2 border-ink font-bold" : row.kind === "subtotal" ? "border-t border-line bg-primary-soft/40 font-semibold" : row.kind === "head" ? "border-t border-line font-semibold text-primary" : ""}>
                        {row.cells.map((c, j) => <td key={j} className={`px-3 py-1 ${r.numeric.includes(j) ? "text-right tabular-nums" : ""}`}>{r.numeric.includes(j) ? (c === null ? "" : fcfa(Number(c))) : j === 0 && /^\d{4}-\d{2}-\d{2}$/.test(String(c)) ? dateFr(String(c)) : c}</td>)}
                      </tr>))}
                  </tbody>
                </table>
              </div>
              {r.rows.length > 3000 && <p className="mt-2 text-sm text-muted">Affichage des 3 000 premières lignes ; l&apos;export Excel contient tout.</p>}
              {r.note && <p className="mt-3 text-sm" data-edition-note>{r.note}</p>}
            </div>)}
        </section>
      </div>
    </>
  );
}
