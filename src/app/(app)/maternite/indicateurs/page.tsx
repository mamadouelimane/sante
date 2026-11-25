import { Card, Input, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ROBSON } from "@/lib/maternity-safety";

export const metadata = { title: "Robson et indicateurs de la maternité" };
export const dynamic = "force-dynamic";
const pct = (a: number, b: number) => (b ? `${(Math.round((a / b) * 1000) / 10).toString().replace(".", ",")} %` : "—");

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? new Date().toISOString().slice(0, 10);
  const from = sp.du ?? new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data: rb }, { data: ind }] = await Promise.all([supabase.rpc("robson_report", { p_from: from, p_to: to }), supabase.rpc("maternity_indicators", { p_from: from, p_to: to })]);
  const groups = new Map(((rb ?? []) as { grp: number; women: number; cs: number }[]).map((r) => [r.grp, r]));
  const total = [...groups.values()].reduce((s, r) => s + Number(r.women), 0), totalCs = [...groups.values()].reduce((s, r) => s + Number(r.cs), 0);
  const i = (ind ?? {}) as Record<string, number | null>;
  return (
    <>
      <PageHeader title="Robson et indicateurs de la maternité" subtitle={`Du ${dateFr(from)} au ${dateFr(to)}`} actions={<LinkButton variant="secondary" href="/maternite">Mère et enfant</LinkButton>} />
      <form className="mb-6 flex flex-wrap items-end gap-2"><Input type="date" name="du" defaultValue={from} aria-label="Du" className="w-auto" /><Input type="date" name="au" defaultValue={to} aria-label="Au" className="w-auto" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:grid-cols-6" data-indicateurs>
        <Stat label="Accouchements" value={i.deliveries ?? 0} />
        <Stat label="Taux de césariennes" value={pct(Number(i.cs ?? 0), Number(i.deliveries ?? 0))} />
        <Stat label="Pertes mesurées au sac" value={pct(Number(i.measured ?? 0), Number(i.deliveries ?? 0))} hint="cible : 100 %" />
        <Stat label="Hémorragies (protocole déclenché)" value={i.pph ?? 0} hint={`${i.pph_complete ?? 0} avec les 5 gestes${i.pph_median_min !== null && i.pph_median_min !== undefined ? ` · médiane ${Math.round(Number(i.pph_median_min))} min` : ""}`} />
        <Stat label="Liste de contrôle complète" value={pct(Number(i.checklist_full ?? 0), Number(i.deliveries ?? 0))} hint="4 moments clés" />
        <Stat label="Décès à revoir" value={i.reviews_due ?? 0} hint={`${i.reviews_done ?? 0} revus sur la période`} />
      </div>
      <Card title="Classification de Robson (tableau OMS)">
        <Table head={["Groupe", "Femmes", "Taille du groupe", "Césariennes", "Taux dans le groupe", "Contribution au taux global"]}>
          {Array.from({ length: 10 }, (_, k) => k + 1).map((g) => { const r = groups.get(g); const w = Number(r?.women ?? 0), c = Number(r?.cs ?? 0); return (
            <tr key={g} data-robson-row={g}><Td><b>{g}</b><div className="text-xs text-muted">{ROBSON[g]}</div></Td><Td>{w}</Td><Td>{pct(w, total)}</Td><Td>{c}</Td><Td>{pct(c, w)}</Td><Td>{pct(c, total)}</Td></tr>); })}
          <tr className="font-semibold"><Td>Total</Td><Td>{total}</Td><Td>100 %</Td><Td>{totalCs}</Td><Td>{pct(totalCs, total)}</Td><Td>{pct(totalCs, total)}</Td></tr>
        </Table>
        <p className="mt-2 text-xs text-muted">Lecture OMS : les groupes 1, 2 et 5 portent en général l&apos;essentiel des césariennes ; un groupe 10 important signale beaucoup de naissances prématurées.</p>
      </Card>
    </>
  );
}
