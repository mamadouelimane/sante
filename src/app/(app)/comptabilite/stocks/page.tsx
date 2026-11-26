import Link from "next/link";
import { Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { postStockVariation } from "../immobilisations-actions";

export const metadata = { title: "Stocks valorisés" };
export const dynamic = "force-dynamic";
type V = { account: string; label: string; lines: number; quantity: number; value: number; expired_value: number };
type B = { account: string; solde: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const m0 = today.slice(0, 8) + "01";
  const [{ data: val }, { data: bal }, { data: losses }, { data: entries }] = await Promise.all([
    supabase.rpc("stock_valuation"),
    supabase.rpc("account_balance", { p_from: "2000-01-01", p_to: today }),
    supabase.rpc("stock_losses", { p_from: m0, p_to: today }),
    supabase.from("journal_entries").select("id, number, entry_date, label").eq("source_type", "stock").order("entry_date", { ascending: false }).limit(12),
  ]);
  const v = (val ?? []) as V[];
  const book = new Map(((bal ?? []) as B[]).map((b) => [b.account, Number(b.solde)]));
  const rows = ["311", "321", "335", "338"].map((a) => ({ account: a, label: v.find((x) => x.account === a)?.label ?? { "311": "Médicaments (pharmacie)", "321": "Consommables médicaux (magasin)", "335": "Fournitures et autres articles (magasin)", "338": "Pièces de rechange (maintenance)" }[a]!, lines: v.find((x) => x.account === a)?.lines ?? 0, value: Number(v.find((x) => x.account === a)?.value ?? 0), expired: Number(v.find((x) => x.account === a)?.expired_value ?? 0), book: book.get(a) ?? 0 }));
  const total = rows.reduce((s, r) => s + r.value, 0), bookTotal = rows.reduce((s, r) => s + r.book, 0);
  const expired = rows.reduce((s, r) => s + r.expired, 0), dep = -(book.get("391") ?? 0);
  const todo = rows.some((r) => r.value !== r.book) || expired !== dep;
  const write = ["admin", "comptable"].includes(staff.role);
  return (
    <>
      <PageHeader title="Stocks valorisés" subtitle="Stock réel de la pharmacie, du magasin et de la maintenance, porté au bilan à chaque clôture (inventaire intermittent)"
        actions={write && todo ? <form action={postStockVariation}><Submit>Passer l&apos;écriture d&apos;inventaire du jour</Submit></form> : undefined} />
      <AccountingNav current="/comptabilite/stocks" />
      {sp.ok && <Notice tone="ok">{sp.ok}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Stock réel valorisé" value={fcfa(total)} />
        <Stat label="Stock au bilan" value={fcfa(bookTotal)} />
        <Stat label="Variation à passer" value={fcfa(total - bookTotal)} />
        <Stat label="Produits périmés en stock" value={fcfa(expired)} hint={`dépréciés : ${fcfa(dep)}`} />
      </div>
      <Table head={["Compte", "Stock", "Lignes", "Valeur réelle", "Au bilan", "Écart", "Périmés"]}>
        {rows.map((r) => (
          <tr key={r.account} data-stock={r.account}>
            <Td className="font-mono">{r.account}</Td><Td>{r.label}</Td><Td className="tabular-nums">{r.lines}</Td>
            <Td className="tabular-nums font-semibold">{fcfa(r.value)}</Td><Td className="tabular-nums">{fcfa(r.book)}</Td>
            <Td className={`tabular-nums ${r.value !== r.book ? "text-warn" : ""}`}>{fcfa(r.value - r.book)}</Td><Td className="tabular-nums">{r.expired ? fcfa(r.expired) : "—"}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-2 text-xs text-muted">Valorisation : lots de la pharmacie au coût d&apos;achat du lot, articles du magasin au coût moyen pondéré, pièces de rechange au coût unitaire. Les produits périmés sont dépréciés à 100 % (compte 391) jusqu&apos;à leur sortie du stock.</p>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-2 text-base font-semibold">Écarts d&apos;inventaire et pertes du mois</h2>
          <Table head={["Origine", "Nature", "Mouvements", "Valeur"]} empty="Aucun écart ni perte ce mois-ci.">
            {((losses ?? []) as { source: string; kind: string; moves: number; value: number }[]).map((l) => (
              <tr key={`${l.source}-${l.kind}`} data-perte={l.kind}><Td>{l.source}</Td><Td>{{ ajustement: "Écart d'inventaire", perime: "Périmés détruits", perte: "Perte" }[l.kind] ?? l.kind}</Td><Td className="tabular-nums">{l.moves}</Td><Td className="tabular-nums">{fcfa(Number(l.value))}</Td></tr>
            ))}
          </Table>
        </div>
        <div>
          <h2 className="mb-2 text-base font-semibold">Écritures d&apos;inventaire</h2>
          <Table head={["Date", "Écriture"]} empty="Aucune.">
            {(entries ?? []).map((e) => <tr key={e.id}><Td>{dateFr(e.entry_date)}</Td><Td><Link className="text-primary" href={`/comptabilite/ecritures/${e.id}`}>{e.number}</Link> <span className="text-xs text-muted">{e.label}</span></Td></tr>)}
          </Table>
        </div>
      </div>
    </>
  );
}
