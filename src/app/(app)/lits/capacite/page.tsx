import Link from "next/link";
import { Notice, PageHeader, Stat } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";

export const dynamic = "force-dynamic";
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/**
 * Tableau de capacité de l'établissement, pour la réunion quotidienne des lits : par service, lits libres, occupés, en nettoyage
 * et bloqués, taux d'occupation, sorties prévues aujourd'hui et demain, demandes de lit et transferts entrants en attente,
 * et solde prévisionnel (lits libres + sorties du jour − demandes en attente).
 */
export default async function Page() {
  await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const supabase = await createClient();
  const today = todayISO(), tomorrow = addDays(today, 1);
  const [{ data: wards }, { data: beds }, { data: adms }, { data: reqs }, { data: trs }] = await Promise.all([
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
    supabase.from("beds").select("ward_id, status"),
    supabase.from("admissions").select("ward_id, expected_discharge").eq("status", "en_cours"),
    supabase.from("bed_requests").select("ward_id, priority").eq("status", "en_attente"),
    supabase.from("ward_transfers").select("to_ward_id, status").in("status", ["demandee", "acceptee"]),
  ]);
  const B = beds ?? [], A = adms ?? [];
  const rows = (wards ?? []).map((w) => {
    const b = B.filter((x) => x.ward_id === w.id), n = (s: string) => b.filter((x) => x.status === s).length;
    const disc = (d: string) => A.filter((a) => a.ward_id === w.id && a.expected_discharge?.slice(0, 10) === d).length;
    const req = (reqs ?? []).filter((r) => r.ward_id === w.id).length + (trs ?? []).filter((t) => t.to_ward_id === w.id).length;
    const usable = b.length - n("bloque");
    return { w, total: b.length, libre: n("libre"), occupe: n("occupe"), nettoyage: n("nettoyage"), bloque: n("bloque"), rate: usable ? Math.round((100 * n("occupe")) / usable) : null,
      today: disc(today), tomorrow: disc(tomorrow), req, balance: n("libre") + n("nettoyage") + disc(today) - req };
  }).filter((r) => r.total > 0);
  const sum = (k: "total" | "libre" | "occupe" | "nettoyage" | "bloque" | "today" | "tomorrow" | "req" | "balance") => rows.reduce((s, r) => s + r[k], 0);
  const th = "border border-line px-2 py-1.5 text-xs";
  return (
    <>
      <AutoRefresh seconds={120} />
      <PageHeader title="Capacité de l'établissement" subtitle={`Réunion des lits du ${dateFr(today)}`} actions={<><Link className="text-sm text-primary" href="/lits">Lits</Link><PrintButton label="Imprimer" /></>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-5" data-kpi>
        <Stat label="Lits libres" value={sum("libre")} />
        <Stat label="En nettoyage" value={sum("nettoyage")} />
        <Stat label="Taux d'occupation" value={sum("total") - sum("bloque") ? `${Math.round((100 * sum("occupe")) / (sum("total") - sum("bloque")))} %` : "—"} />
        <Stat label="Sorties prévues aujourd'hui" value={sum("today")} />
        <Stat label="Demandes de lit en attente" value={sum("req")} />
      </div>
      {!rows.length ? <Notice tone="info">Aucun lit déclaré.</Notice> : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
          <table className="w-full border-collapse text-center text-sm" data-no-stack data-capacite>
            <thead><tr><th className={`${th} text-left`}>Service</th><th className={th}>Lits</th><th className={th}>Libres</th><th className={th}>Occupés</th><th className={th}>Nettoyage</th><th className={th}>Bloqués</th><th className={th}>Occupation</th><th className={th}>Sorties aujourd&apos;hui</th><th className={th}>Sorties demain</th><th className={th}>Demandes en attente</th><th className={th}>Solde prévisionnel</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.w.id} data-service={r.w.name}>
                <td className={`${th} text-left font-medium`}><Link className="text-primary" href="/lits">{r.w.name}</Link></td><td className={th}>{r.total}</td><td className={`${th} font-semibold text-ok`} data-libres>{r.libre}</td><td className={th}>{r.occupe}</td>
                <td className={th}>{r.nettoyage || ""}</td><td className={th}>{r.bloque || ""}</td>
                <td className={`${th} ${r.rate !== null && r.rate >= 100 ? "font-semibold text-danger" : r.rate !== null && r.rate >= 90 ? "text-warn" : ""}`} data-taux>{r.rate === null ? "—" : `${r.rate} %`}</td>
                <td className={th} data-sorties>{r.today || ""}</td><td className={th}>{r.tomorrow || ""}</td><td className={th} data-demandes>{r.req || ""}</td>
                <td className={`${th} font-semibold ${r.balance < 0 ? "text-danger" : ""}`} data-solde>{r.balance}</td>
              </tr>))}
              <tr className="font-semibold"><td className={`${th} text-left`}>Total</td>{(["total", "libre", "occupe", "nettoyage", "bloque"] as const).map((k) => <td key={k} className={th}>{sum(k)}</td>)}<td className={th} />{(["today", "tomorrow", "req", "balance"] as const).map((k) => <td key={k} className={th}>{sum(k)}</td>)}</tr>
            </tbody>
          </table>
        </div>)}
      <p className="mt-2 text-xs text-muted">Solde prévisionnel = lits libres + lits en nettoyage + sorties prévues aujourd&apos;hui − demandes de lit et transferts entrants en attente. Un solde négatif annonce un manque de lits.</p>
    </>
  );
}
