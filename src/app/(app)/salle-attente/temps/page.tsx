import Link from "next/link";
import { Card, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { period } from "@/lib/accounting";
import { PeriodForm } from "@/app/(app)/comptabilite/nav";

export const metadata = { title: "Temps d'attente" };
type W = { step: string; is_total: boolean; department_id: string | null; department: string; n: number; median_min: number | null; p90_min: number | null; over_60: number };
const STEP: Record<string, string> = { guichet: "Borne → guichet d’accueil", consultation: "Enregistrement → début de consultation", duree: "Durée de la consultation" };
const fr = (v: number | null) => (v === null || v === undefined ? "—" : `${String(Number(v)).replace(".", ",")} min`);

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction", "qualite", "accueil", "medecin"]);
  const sp = await searchParams;
  const p = period(sp);
  const du = sp.du ? p.du : new Date(Date.now() - 29 * 864e5).toISOString().slice(0, 10), au = p.au;
  const supabase = await createClient();
  const [{ data }, { data: ms }] = await Promise.all([
    supabase.rpc("waiting_stats", { p_from: du, p_to: au }),
    supabase.from("messaging_settings").select("turn_notice, turn_rank").maybeSingle(),
  ]);
  const rows = (data ?? []) as W[];
  const total = (s: string) => rows.find((r) => r.step === s && r.is_total);
  return (
    <>
      <PageHeader title="Temps d’attente" subtitle="Mesurés à chaque étape du passage : médiane, 90e centile et attentes de plus d’une heure"
        actions={<Link className="text-sm text-primary" href="/salle-attente">Salle d’attente</Link>} />
      {!ms?.turn_notice && <Notice tone="info">Le message « votre tour approche » n’est pas activé. <Link className="text-primary" href="/parametres/messages">Paramètres › Messages</Link></Notice>}
      <PeriodForm du={du} au={au} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3" data-wait-stats>
        {Object.entries(STEP).map(([k, label]) => { const t = total(k); return <Stat key={k} label={label} value={<span data-step={k} data-median={t?.median_min ?? ""}>{fr(t?.median_min ?? null)}</span>} hint={t ? `90 % des patients en moins de ${fr(t.p90_min)} · ${t.n} passages` : "aucune mesure"} />; })}
      </div>
      {Object.entries(STEP).map(([k, label]) => {
        const rs = rows.filter((r) => r.step === k && !r.is_total);
        return (
          <Card key={k} title={label} className="mb-4">
            <Table head={["Service", "Passages", "Médiane", "90e centile", "Plus d’1 h"]} empty="Aucune mesure sur la période.">
              {rs.map((r) => <tr key={r.department_id ?? "none"} data-wait={`${k}:${r.department}`}><Td>{r.department}</Td><Td>{r.n}</Td><Td className="tabular-nums">{fr(r.median_min)}</Td><Td className="tabular-nums">{fr(r.p90_min)}</Td><Td className={r.over_60 ? "font-semibold text-danger" : ""}>{r.over_60}</Td></tr>)}
            </Table>
          </Card>);
      })}
    </>
  );
}
