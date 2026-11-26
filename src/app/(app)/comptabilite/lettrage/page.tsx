import Link from "next/link";
import { Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { manualLettrage, runAutoLettrage, unletter } from "../rapprochement-actions";

export const metadata = { title: "Lettrage et balances âgées" };
export const dynamic = "force-dynamic";
const ACCOUNTS: Record<string, string> = { "4111": "Patients", "4112": "Organismes (CSU, IPM, assurances)", "4113": "État (gratuités, Plan Sésame)", "401": "Fournisseurs" };

type Aged = { partner: string; total: number; j0_30: number; j31_90: number; j91_180: number; j181_365: number; plus_365: number; plus_ancienne: string | null };
type L = { id: string; debit: number; credit: number; label: string | null; partner: string | null; lettrage: string | null; entry: { id: string; number: string | null; entry_date: string; label: string } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const account = ACCOUNTS[sp.compte] ? sp.compte : "4111";
  const supabase = await createClient();
  let q = supabase.from("entry_lines").select("id, debit, credit, label, partner, lettrage, entry:journal_entries!inner(id, number, entry_date, label, status)").eq("account", account).is("lettrage", null).eq("entry.status", "validee").order("partner").limit(300);
  if (sp.tiers) q = q.ilike("partner", `%${sp.tiers}%`);
  const [{ data: aged }, { data: open }, { data: done }] = await Promise.all([
    supabase.rpc("aged_balance", { p_account: account, p_date: new Date().toISOString().slice(0, 10) }),
    q,
    supabase.from("entry_lines").select("lettrage, lettered_at, debit").eq("account", account).not("lettrage", "is", null).order("lettered_at", { ascending: false }).limit(200),
  ]);
  const rows = (aged ?? []) as Aged[];
  const sum = (k: keyof Aged) => rows.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const codes = [...new Map(((done ?? []) as { lettrage: string; lettered_at: string; debit: number }[]).map((d) => [d.lettrage, d])).values()].slice(0, 20);
  const write = ["admin", "comptable"].includes(staff.role);
  return (
    <>
      <PageHeader title="Lettrage et balances âgées" subtitle="Rapprochement des factures et des règlements de chaque tiers ; ancienneté de ce qui reste dû"
        actions={write ? <form action={runAutoLettrage}><Submit variant="secondary">Lettrage automatique</Submit></form> : undefined} />
      <AccountingNav current="/comptabilite/lettrage" />
      {sp.ok && <Notice tone="ok">{sp.ok}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap gap-3 text-sm">{Object.entries(ACCOUNTS).map(([k, v]) => <Link key={k} href={`/comptabilite/lettrage?compte=${k}`} className={k === account ? "font-semibold" : "text-primary"}>{k} · {v}</Link>)}</div>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label={account === "401" ? "Dû aux fournisseurs" : "Reste dû"} value={fcfa(sum("total"))} />
        <Stat label="Moins de 90 jours" value={fcfa(sum("j0_30") + sum("j31_90"))} />
        <Stat label="De 91 à 365 jours" value={fcfa(sum("j91_180") + sum("j181_365"))} />
        <Stat label="Plus d'un an" value={fcfa(sum("plus_365"))} />
      </div>
      <h2 className="mb-2 text-base font-semibold">Balance âgée : {ACCOUNTS[account]}</h2>
      <Table head={["Tiers", "Total", "0-30 j", "31-90 j", "91-180 j", "181-365 j", "> 1 an", "Depuis"]} empty="Rien à recevoir ni à payer.">
        {rows.slice(0, 100).map((r) => (
          <tr key={r.partner} data-agee={r.partner}>
            <Td>{r.partner}</Td>
            <Td className="font-semibold tabular-nums">{fcfa(Number(r.total))}</Td>
            {(["j0_30", "j31_90", "j91_180", "j181_365", "plus_365"] as const).map((k) => <Td key={k} className={`tabular-nums ${k === "plus_365" && Number(r[k]) > 0 ? "text-danger" : ""}`}>{Number(r[k]) ? fcfa(Number(r[k])) : "—"}</Td>)}
            <Td>{r.plus_ancienne ? dateFr(r.plus_ancienne) : "—"}</Td>
          </tr>
        ))}
      </Table>
      <h2 className="mb-2 mt-8 text-base font-semibold">Lignes non lettrées</h2>
      <form className="mb-3 flex gap-2"><input type="hidden" name="compte" value={account} /><input name="tiers" defaultValue={sp.tiers ?? ""} placeholder="Filtrer par tiers" className="rounded-lg border border-line px-3 py-2 text-sm" /><button className="text-sm text-primary">Filtrer</button></form>
      <form action={manualLettrage.bind(null, account)} data-lettrage-manuel>
        <Table head={["", "Date", "Écriture", "Tiers", "Débit", "Crédit"]} empty="Tout est lettré.">
          {((open ?? []) as unknown as L[]).map((l) => (
            <tr key={l.id}>
              <Td>{write && <input type="checkbox" name="line" value={l.id} aria-label="Sélectionner" />}</Td>
              <Td>{dateFr(l.entry.entry_date)}</Td>
              <Td><Link className="text-primary" href={`/comptabilite/ecritures/${l.entry.id}`}>{l.entry.number}</Link> <span className="text-xs text-muted">{l.entry.label}</span></Td>
              <Td>{l.partner ?? "—"}</Td>
              <Td className="tabular-nums">{l.debit ? fcfa(l.debit) : ""}</Td>
              <Td className="tabular-nums">{l.credit ? fcfa(l.credit) : ""}</Td>
            </tr>
          ))}
        </Table>
        {write && <div className="mt-3"><Submit variant="secondary">Lettrer les lignes cochées (débit = crédit)</Submit></div>}
      </form>
      {codes.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 text-base font-semibold">Derniers lettrages</h2>
          <div className="flex flex-wrap gap-2 text-sm">{codes.map((c) => (
            <form key={c.lettrage} action={unletter.bind(null, account, c.lettrage)} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1">
              <span className="font-mono">{c.lettrage}</span>{write && <button className="text-xs text-muted" title="Délettrer">×</button>}
            </form>
          ))}</div>
        </>
      )}
    </>
  );
}
