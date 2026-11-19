import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";
import { runChecks } from "@/lib/health";

export const dynamic = "force-dynamic";
export const metadata = { title: "État du service" };

type Day = { jour: string; mesures: number; ok: number; incident: number | null };
type S = { last: { at: string; ok: boolean; db_ms: number } | null; mesures_24h: number; latence_24h: number | null; dispo_90j: number | null; jours: Day[] };
type Inc = { id: string; title: string; severity: string; status: string; components: string[]; started_at: string; resolved_at: string | null;
  updates: { status: string; message: string; at: string }[] };

const STATUS: Record<string, string> = { prevu: "Maintenance prévue", enquete: "En cours d'analyse", identifie: "Cause identifiée", surveillance: "Corrigé, sous surveillance", resolu: "Résolu" };
const SEV: Record<string, string> = { maintenance: "Maintenance", mineur: "Perturbation mineure", majeur: "Perturbation majeure", critique: "Panne" };
const dt = (s: string) => new Date(s).toLocaleString("fr-FR", { timeZone: "Africa/Dakar", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Page publique d'état du service : sondes en direct, disponibilité sur 90 jours, incidents. */
export default async function Page() {
  const live = await runChecks("page");
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [{ data: st }, { data: inc }] = await Promise.all([
    db.rpc("platform_status", { p_days: 90 }),
    db.from("platform_incidents").select("id, title, severity, status, components, started_at, resolved_at, updates:platform_incident_updates(status, message, at)")
      .or(`resolved_at.is.null,resolved_at.gte.${since}`).order("started_at", { ascending: false }).limit(20),
  ]);
  const s = st as S | null;
  const incidents = (inc ?? []) as Inc[];
  const open = incidents.filter((i) => !i.resolved_at && i.status !== "prevu");
  const planned = incidents.filter((i) => i.status === "prevu");
  const global = live.status === "panne" || open.some((i) => i.severity === "critique") ? "panne" : live.status === "degrade" || open.length ? "degrade" : "ok";
  const banner = { ok: ["Tous les services fonctionnent normalement", "bg-ok"], degrade: ["Service perturbé", "bg-warn"], panne: ["Service indisponible", "bg-danger"] }[global];

  return (
    <main className="mx-auto max-w-3xl px-4 py-10" data-etat={global}>
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · état du service</div>
      <div className={`mt-3 rounded-xl px-5 py-4 text-lg font-bold text-white ${banner[1]}`}>{banner[0]}</div>
      <p className="mt-2 text-xs text-muted">Vérifié le {dt(live.at)} · version {live.version}</p>

      {planned.map((i) => (
        <div key={i.id} className="mt-4 rounded-xl border border-info bg-info-soft p-4 text-sm"><b>{i.title}</b> · {SEV[i.severity]} à partir du {dt(i.started_at)}
          {i.updates.at(-1) && <p className="mt-1">{i.updates.sort((a, b) => a.at.localeCompare(b.at)).at(-1)!.message}</p>}</div>
      ))}

      <section className="mt-6 rounded-xl border border-line bg-white">
        {live.checks.map((c) => (
          <div key={c.name} className="flex items-center justify-between border-b border-line px-5 py-3 last:border-0" data-composant={c.name} data-ok={c.ok ? "1" : "0"}>
            <span className="font-semibold">{c.name}</span>
            <span className={`text-sm font-semibold ${c.ok ? "text-ok" : "text-danger"}`}>{c.ok ? "Opérationnel" : "Indisponible"}{c.ms !== null && c.ok ? <span className="ml-2 font-normal text-muted">{c.ms} ms</span> : null}</span>
          </div>
        ))}
      </section>

      {s && (
        <section className="mt-6 rounded-xl border border-line bg-white p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-semibold">Disponibilité sur 90 jours</h2>
            <span className="text-sm" data-dispo={s.dispo_90j ?? ""}>{s.dispo_90j !== null ? `${String(s.dispo_90j).replace(".", ",")} %` : "—"}</span>
          </div>
          <div className="mt-3 flex h-10 gap-[2px]" data-jours={s.jours.length}>
            {s.jours.map((d) => {
              const pct = d.mesures ? d.ok / d.mesures : null;
              const color = d.incident === 3 || (pct !== null && pct < 0.9) ? "bg-danger" : d.incident === 2 || (pct !== null && pct < 0.99) ? "bg-warn" : d.incident === 1 ? "bg-amber-300" : pct === null ? "bg-line" : "bg-ok";
              return <div key={d.jour} className={`flex-1 rounded-sm ${color}`} title={`${new Date(d.jour).toLocaleDateString("fr-FR")} : ${pct === null ? "pas de mesure" : `${Math.round(pct * 1000) / 10} % des mesures réussies (${d.mesures})`}`} />;
            })}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted"><span>il y a 90 jours</span><span>aujourd&apos;hui</span></div>
          <p className="mt-3 text-xs text-muted">{s.mesures_24h} mesure(s) ces dernières 24 h{s.latence_24h !== null ? `, temps de réponse médian de la base : ${s.latence_24h} ms` : ""}.</p>
        </section>
      )}

      <section className="mt-6">
        <h2 className="font-semibold">Incidents des 14 derniers jours</h2>
        {incidents.filter((i) => i.status !== "prevu").length === 0 && <p className="mt-2 text-sm text-muted" data-aucun-incident>Aucun incident signalé.</p>}
        {incidents.filter((i) => i.status !== "prevu").map((i) => (
          <article key={i.id} className="mt-3 rounded-xl border border-line bg-white p-4" data-incident={i.status}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <b>{i.title}</b>
              <span className={`text-xs font-semibold ${i.resolved_at ? "text-ok" : "text-danger"}`}>{STATUS[i.status]}</span>
            </div>
            <div className="text-xs text-muted">{SEV[i.severity]}{i.components.length ? ` · ${i.components.join(", ")}` : ""} · début {dt(i.started_at)}{i.resolved_at ? ` · fin ${dt(i.resolved_at)}` : ""}</div>
            <ol className="mt-2 space-y-1 border-l-2 border-line pl-3 text-sm">
              {[...i.updates].sort((a, b) => b.at.localeCompare(a.at)).map((u, k) => <li key={k}><span className="font-semibold">{STATUS[u.status]}</span> <span className="text-xs text-muted">{dt(u.at)}</span><br />{u.message}</li>)}
            </ol>
          </article>
        ))}
      </section>
      <p className="mt-8 text-xs text-muted">Sonde technique pour les outils de surveillance : <code>/api/sante</code> (réponse 503 en cas de panne).</p>
    </main>
  );
}
