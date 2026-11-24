import Link from "next/link";
import { Card, Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SPECIMENS, pctTone } from "@/lib/micro";

export const metadata = { title: "Antibiogramme de l'hôpital" };
const PERIODS: Record<string, number> = { "12": 12, "24": 24, "6": 6 };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo", "medecin", "infirmier", "pharmacie", "direction", "qualite"]);
  const sp = await searchParams;
  const months = PERIODS[sp.mois] ?? 12;
  const to = new Date(), from = new Date(Date.now() - months * 30.44 * 864e5);
  const supabase = await createClient();
  const { data } = await supabase.rpc("antibiogram", { p_from: from.toISOString().slice(0, 10), p_to: to.toISOString().slice(0, 10), p_specimen: sp.prelevement || null, p_ward: sp.service || null });
  const rows = (data ?? []) as { organism: string; antibiotic: string; tested: number; susceptible: number; pct: number }[];
  const orgs = [...new Set(rows.map((r) => r.organism))];
  const abs = [...new Set(rows.map((r) => r.antibiotic))].sort();
  const isolates = (o: string) => Math.max(0, ...rows.filter((r) => r.organism === o).map((r) => r.tested));
  const link = (k: string, v: string) => { const q = new URLSearchParams({ mois: String(months), prelevement: sp.prelevement ?? "", service: sp.service ?? "", [k]: v }); return `/labo/antibiogramme?${q}`; };
  const pill = (on: boolean) => `rounded-full border px-3 py-1 ${on ? "border-ink font-semibold" : "border-line"}`;
  return (
    <>
      <PageHeader title="Antibiogramme de l’hôpital" subtitle={`Pourcentage de souches sensibles, premier isolat par patient et par germe, ${months} derniers mois`} actions={<Link className="text-sm text-primary" href="/labo/microbiologie">Saisie des isolats</Link>} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {["6", "12", "24"].map((m) => <Link key={m} href={link("mois", m)} className={pill(String(months) === m)}>{m} mois</Link>)}
        <span className="mx-2 text-muted">·</span>
        <Link href={link("prelevement", "")} className={pill(!sp.prelevement)}>Tous prélèvements</Link>
        {["sang", "urine", "pus"].map((k) => <Link key={k} href={link("prelevement", k)} className={pill(sp.prelevement === k)}>{SPECIMENS[k]}</Link>)}
        <span className="mx-2 text-muted">·</span>
        <Link href={link("service", "")} className={pill(!sp.service)}>Tous patients</Link>
        <Link href={link("service", "hospitalise")} className={pill(sp.service === "hospitalise")}>Hospitalisés</Link>
        <Link href={link("service", "externe")} className={pill(sp.service === "externe")}>Externes</Link>
      </div>
      <Notice tone="info">Guide le traitement probabiliste avant le résultat du patient. Un germe avec moins de 30 isolats est signalé : son pourcentage est peu fiable (recommandation CLSI M39).
        Vert : au moins 80 % de sensibles ; orange : 60 à 79 % ; rouge : moins de 60 %.</Notice>
      {orgs.length === 0 ? <Card><p className="text-sm text-muted" data-vide>Aucun isolat sur la période.</p></Card> : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="text-sm" data-antibiogram>
            <thead><tr><th className="sticky left-0 bg-surface p-2 text-left">Germe (isolats)</th>{abs.map((a) => <th key={a} className="p-2 text-xs font-medium [writing-mode:vertical-rl] rotate-180">{a}</th>)}</tr></thead>
            <tbody>{orgs.map((o) => (
              <tr key={o} className="border-t border-line" data-org={o}>
                <td className="sticky left-0 bg-surface p-2 italic">{o} <span className="not-italic text-muted">({isolates(o)})</span>{isolates(o) < 30 && <span className="ml-1 text-xs not-italic text-warning" data-few>peu d’isolats</span>}</td>
                {abs.map((a) => { const r = rows.find((x) => x.organism === o && x.antibiotic === a); return (
                  <td key={a} className="p-1 text-center">{r ? <span className={`inline-block min-w-10 rounded px-1 py-0.5 font-semibold tabular-nums ${pctTone(r.pct)}`} title={`${r.susceptible}/${r.tested} sensibles`} data-cell={`${o}|${a}`}>{r.pct}</span> : ""}</td>); })}
              </tr>))}</tbody>
          </table>
        </div>)}
    </>
  );
}
