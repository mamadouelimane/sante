import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { minutesSince } from "@/lib/format";
import { ER_STATUS, TRIAGE } from "@/lib/labels";
import { ER_ROLES } from "@/lib/types";

export const metadata = { title: "Tableau des urgences" };

// couleurs de tri lisibles de loin : contraste AA (texte blanc sur teinte foncée, texte noir sur le jaune du niveau 3)
const COLOR: Record<number, string> = { 1: "bg-red-800 text-white", 2: "bg-orange-700 text-white", 3: "bg-amber-400 text-black", 4: "bg-sky-700 text-white", 5: "bg-slate-600 text-white" };
const dur = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);

/** Tableau mural du service : initiales seulement (confidentialité), rafraîchi toutes les 30 s. */
export default async function Page() {
  await requireRole([...ER_ROLES, "direction"]);
  const supabase = await createClient();
  const { data } = await supabase.from("er_visits").select("id, arrived_at, seen_at, reevaluated_at, triage, complaint, box, status, news2, gcs, suggested_triage, patient:patients(first_name, last_name, birth_date)")
    .neq("status", "sorti").order("triage").order("arrived_at");
  type R = { id: string; arrived_at: string; seen_at: string | null; reevaluated_at: string | null; triage: number; complaint: string; box: string | null; status: string; news2: number | null; gcs: number | null; suggested_triage: number | null;
    patient: { first_name: string; last_name: string; birth_date: string | null } | null };
  const rows = (data ?? []) as unknown as R[];
  const age = (b: string | null) => (b ? `${Math.floor((Date.now() - new Date(b).getTime()) / 31_557_600_000)} a` : "");
  const initials = (p: R["patient"]) => (p ? `${p.first_name[0] ?? ""}. ${p.last_name.slice(0, 3).toUpperCase()}.` : "?");
  const cols = ["attente", "en_soins", "observation"] as const;
  const late = rows.filter((r) => r.status === "attente" && minutesSince(r.arrived_at) > TRIAGE[r.triage].delay).length;

  return (
    <div className="-m-4 min-h-screen bg-slate-900 p-4 text-white sm:-m-6 sm:p-6" data-tableau>
      <AutoRefresh seconds={30} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Urgences · {rows.length} patient{rows.length > 1 ? "s" : ""}</h1>
        <div className="flex items-center gap-4 text-lg">
          {late > 0 && <span className="rounded bg-red-700 px-3 py-1 font-bold" data-retard={late}>{late} au-delà du délai</span>}
          <span suppressHydrationWarning>{new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" })}</span>
          <Link href="/urgences" className="text-sm underline">Retour</Link>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {cols.map((c) => {
          const list = rows.filter((r) => r.status === c);
          return (
            <section key={c} data-col={c}>
              <h2 className="mb-2 text-lg font-semibold text-slate-300">{ER_STATUS[c].label} ({list.length})</h2>
              <div className="flex flex-col gap-2">
                {list.map((r) => {
                  const wait = minutesSince(r.arrived_at);
                  const over = r.status === "attente" && wait > TRIAGE[r.triage].delay;
                  const reeval = r.status !== "attente" && minutesSince(r.reevaluated_at ?? r.seen_at ?? r.arrived_at) > (r.triage <= 2 ? 30 : 60);
                  return (
                    <div key={r.id} className={`rounded-xl p-3 ${COLOR[r.triage]} ${over ? "ring-4 ring-white" : ""}`} data-carte={r.triage} data-over={over ? "" : undefined}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xl font-bold">{initials(r.patient)} <span className="text-base font-normal">{age(r.patient?.birth_date ?? null)}</span></span>
                        <span className="flex items-center gap-2 text-sm font-semibold">{over && <span className="rounded bg-[#ffffff] px-1.5 text-xs font-bold text-red-800">Délai dépassé</span>}{r.box ?? "—"}</span>
                      </div>
                      <div className="truncate text-sm">{r.complaint}</div>
                      <div className="mt-1 flex flex-wrap gap-2 text-sm">
                        <span className="rounded bg-black/25 px-2">{TRIAGE[r.triage].label.split(" · ")[0]}</span>
                        <span className="rounded bg-black/25 px-2">{dur(wait)}</span>
                        {r.news2 !== null && <span className="rounded bg-black/25 px-2">NEWS2 {r.news2}</span>}
                        {r.gcs !== null && r.gcs < 15 && <span className="rounded bg-black/25 px-2">GCS {r.gcs}</span>}
                        {r.suggested_triage && r.suggested_triage < r.triage && <span className="rounded bg-yellow-300 px-2 font-bold text-black">Retrier</span>}
                        {reeval && <span className="rounded bg-white/90 px-2 font-semibold text-black">Réévaluer</span>}
                      </div>
                    </div>
                  );
                })}
                {!list.length && <div className="rounded-xl border border-dashed border-slate-600 p-4 text-center text-slate-400">Aucun patient</div>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
