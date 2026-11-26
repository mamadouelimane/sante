import Link from "next/link";
import { Card, LinkButton, Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { loadStatements, yearParam } from "./data";

export const metadata = { title: "États financiers" };
const VUES = [["bilan", "Bilan"], ["resultat", "Compte de résultat"], ["flux", "Flux de trésorerie"]] as const;
const CAT = { activite: "Flux des activités opérationnelles", investissement: "Flux des activités d'investissement", financement: "Flux des activités de financement" } as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const year = yearParam(sp.annee);
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "bilan";
  const supabase = await createClient();
  const s = await loadStatements(supabase, year);
  const now = new Date().getUTCFullYear();
  const years = Array.from({ length: 6 }, (_, i) => now - i);
  const { bilan, resultat, flows } = s;
  const netFlow = flows.reduce((t, f) => t + f.inflow - f.outflow, 0);
  return (
    <>
      <PageHeader title="États financiers" subtitle={`SYSCOHADA révisé — exercice ${year}, arrêté au ${s.end.split("-").reverse().join("/")}${s.closed ? " (clôturé)" : " (provisoire)"}`}
        actions={<LinkButton prefetch={false} variant="secondary" href={`/comptabilite/etats/export?annee=${year}`}>Exporter la liasse (CSV)</LinkButton>} />
      <AccountingNav current="/comptabilite/etats" />
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        {VUES.map(([k, l]) => <Link key={k} href={`?vue=${k}&annee=${year}`} className={`rounded-full border px-3 py-1 text-sm ${vue === k ? "border-primary bg-primary text-white" : "border-line"}`}>{l}</Link>)}
        <span className="ml-auto text-sm text-muted">Exercice :</span>
        {years.map((y) => <Link key={y} href={`?vue=${vue}&annee=${y}`} className={`rounded px-2 py-1 text-sm ${y === year ? "font-bold text-primary" : "text-muted"}`}>{y}</Link>)}
      </div>
      {!s.closed && <Notice tone="info">États provisoires : l’exercice n’est pas clôturé. Le résultat figure au passif (rubrique CJ) en attendant la clôture et l’affectation (onglet Exercices).</Notice>}
      {vue === "bilan" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Actif">
            <table className="w-full text-sm" data-bilan="actif">
              <thead><tr className="text-left text-xs text-muted"><th>Réf.</th><th>Rubrique</th><th className="text-right">Brut</th><th className="text-right">Amort./dépréc.</th><th className="text-right">Net</th></tr></thead>
              <tbody>
                {bilan.actif.map((l) => <tr key={l.ref} className="border-t border-line" data-ref={l.ref}><td className="py-1.5 font-mono text-xs">{l.ref}</td><td>{l.label}</td><td className="text-right tabular-nums">{fcfa(l.brut ?? 0)}</td><td className="text-right tabular-nums">{fcfa(l.amort ?? 0)}</td><td className="text-right font-semibold tabular-nums" data-net={l.net}>{fcfa(l.net)}</td></tr>)}
                <tr className="border-t-2 border-ink font-bold"><td /><td className="py-2">Total actif</td><td /><td /><td className="text-right tabular-nums" data-total="actif">{fcfa(bilan.totalActif)}</td></tr>
              </tbody>
            </table>
          </Card>
          <Card title="Passif">
            <table className="w-full text-sm" data-bilan="passif">
              <thead><tr className="text-left text-xs text-muted"><th>Réf.</th><th>Rubrique</th><th className="text-right">Net</th></tr></thead>
              <tbody>
                {bilan.passif.map((l) => <tr key={l.ref} className="border-t border-line" data-ref={l.ref}><td className="py-1.5 font-mono text-xs">{l.ref}</td><td>{l.label}</td><td className="text-right font-semibold tabular-nums" data-net={l.net}>{fcfa(l.net)}</td></tr>)}
                <tr className="border-t-2 border-ink font-bold"><td /><td className="py-2">Total passif</td><td className="text-right tabular-nums" data-total="passif">{fcfa(bilan.totalPassif)}</td></tr>
              </tbody>
            </table>
          </Card>
          <div className={`lg:col-span-2 text-sm ${bilan.balanced ? "text-ok" : "text-danger font-semibold"}`} data-balanced={String(bilan.balanced)}>
            {bilan.balanced ? "Bilan équilibré." : `Écart actif − passif : ${fcfa(bilan.totalActif - bilan.totalPassif)} — vérifiez la balance (comptes d’attente, écritures en brouillon).`}
          </div>
        </div>)}
      {vue === "resultat" && (
        <Card title="Compte de résultat et soldes intermédiaires de gestion">
          <table className="w-full text-sm" data-cr>
            <tbody>
              {resultat.lines.map((l, i) => (
                <tr key={i} className={l.total ? "border-t border-ink font-bold" : "text-muted"} data-ref={l.ref}>
                  <td className="w-12 py-1.5 font-mono text-xs">{l.ref ?? ""}</td><td className={l.total ? "" : "pl-3"}>{l.label}</td>
                  <td className="text-right tabular-nums" data-value={l.value}>{fcfa(l.value)}</td></tr>))}
              <tr className="border-t border-line"><td /><td className="py-2">Capacité d’autofinancement globale (CAFG)</td><td className="text-right font-semibold tabular-nums">{fcfa(resultat.cafg)}</td></tr>
            </tbody>
          </table>
          {!resultat.consistent && <p className="mt-2 text-sm text-danger">Des comptes de gestion ne sont rattachés à aucune rubrique : contrôlez le plan comptable.</p>}
        </Card>)}
      {vue === "flux" && (
        <Card title="Tableau des flux de trésorerie (méthode directe)">
          <table className="w-full text-sm" data-flux>
            <tbody>
              <tr className="font-semibold"><td className="py-1.5">Trésorerie nette au 1er janvier</td><td /><td /><td className="text-right tabular-nums">{fcfa(s.cashStart)}</td></tr>
              {(Object.keys(CAT) as (keyof typeof CAT)[]).map((c) => {
                const fs = flows.filter((f) => f.category === c), net = fs.reduce((t, f) => t + f.inflow - f.outflow, 0);
                return [<tr key={c} className="border-t border-ink font-bold" data-cat={c}><td className="py-2">{CAT[c]}</td><td className="text-right text-xs text-muted">Encaissements</td><td className="text-right text-xs text-muted">Décaissements</td><td className="text-right tabular-nums" data-net={net}>{fcfa(net)}</td></tr>,
                  ...fs.map((f) => <tr key={c + f.label} className="text-muted"><td className="pl-3">{f.label}</td><td className="text-right tabular-nums">{fcfa(f.inflow)}</td><td className="text-right tabular-nums">{fcfa(f.outflow)}</td><td /></tr>)];
              })}
              <tr className="border-t-2 border-ink font-bold"><td className="py-2">Variation de la trésorerie</td><td /><td /><td className="text-right tabular-nums">{fcfa(netFlow)}</td></tr>
              <tr className="font-semibold"><td className="py-1.5">Trésorerie nette en fin de période</td><td /><td /><td className="text-right tabular-nums" data-cash-end={s.cashEnd}>{fcfa(s.cashEnd)}</td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">Chaque mouvement des comptes de trésorerie (classe 5) est classé selon sa contrepartie. Les virements internes entre caisses et banques s’annulent.</p>
        </Card>)}
    </>
  );
}
