import Link from "next/link";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { STEPS, delay, nextStep, stepIndex, type StepKey, type Timed } from "@/lib/theatre-steps";
import { stamp } from "../safety-actions";

export const dynamic = "force-dynamic";
type S = Timed & { id: string; procedure: string; urgency: string; tracking_code: string | null; theatre_id: string | null;
  patient: { first_name: string; last_name: string; file_number: string } | null; surgeon: { full_name: string } | null };
const hm = (d: string) => new Date(d).toISOString().slice(11, 16);
const LABEL = Object.fromEntries(STEPS) as Record<StepKey, string>;

/**
 * Bloc en temps réel : le programme du jour par salle, l'étape où en est chaque patient (horodatée d'un geste),
 * les retards à l'entrée en salle et les dépassements de durée. Rafraîchi toutes les 30 secondes.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour! : new Date().toISOString().slice(0, 10);
  const next = new Date(+new Date(day) + 86_400_000).toISOString().slice(0, 10);
  const [{ data: theatres }, { data: raw }] = await Promise.all([
    supabase.from("theatres").select("id, name").eq("active", true).order("name"),
    supabase.from("surgeries").select(`id, procedure, urgency, status, scheduled_at, duration_min, tracking_code, theatre_id, ${STEPS.map(([k]) => k).join(", ")}, patient:patients(first_name, last_name, file_number), surgeon:profiles!surgeries_surgeon_id_fkey(full_name)`)
      .gte("scheduled_at", day).lt("scheduled_at", next).order("scheduled_at"),
  ]);
  const all = (raw ?? []) as unknown as S[];
  const list = all.filter((s) => s.status !== "annulee");
  const cols = [...(theatres ?? []).map((t) => ({ id: t.id as string, name: t.name as string })), { id: "", name: "Sans salle" }]
    .map((t) => ({ ...t, items: list.filter((s) => (s.theatre_id ?? "") === t.id) })).filter((t) => t.id || t.items.length);
  const live = list.filter((s) => s.in_room_at && !s.out_room_at);
  const late = list.filter((s) => delay(s));
  const back = `/bloc/temps-reel${sp.jour ? `?jour=${day}` : ""}`;
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader title="Bloc en temps réel" subtitle={`${list.length} intervention(s) · ${live.length} en salle · ${list.filter((s) => s.status === "terminee" || s.out_room_at).length} terminée(s) · ${late.length} en retard${all.length - list.length ? ` · ${all.length - list.length} annulée(s)` : ""}`}
        actions={<Link className="text-sm text-primary" href="/ecran-bloc" target="_blank">Écran des familles ↗</Link>} />
      <form className="mb-3 flex items-end gap-2 print:hidden"><label className="text-sm">Journée <input type="date" name="jour" defaultValue={day} className="ml-1 rounded-lg border border-line px-2 py-1" /></label><button className="rounded-lg border border-line-strong px-3 py-1 text-sm">Afficher</button></form>
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {!list.length ? <Notice tone="info">Aucune intervention ce jour-là.</Notice> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-board>
          {cols.map((t) => {
            const busy = t.items.find((s) => s.in_room_at && !s.out_room_at);
            return (
              <section key={t.id || "aucune"} className="rounded-[var(--radius-card)] border border-line bg-surface" data-theatre={t.name} aria-labelledby={`salle-${t.id || "x"}`}>
                <header className="flex items-center justify-between border-b border-line px-4 py-2">
                  <h2 id={`salle-${t.id || "x"}`} className="font-semibold">{t.name}</h2>
                  {t.id && <Badge tone={busy ? "warn" : "ok"}>{busy ? "occupée" : "libre"}</Badge>}
                </header>
                <ol className="divide-y divide-line">
                  {t.items.map((s) => {
                    const i = stepIndex(s), nx = nextStep(s), d = delay(s);
                    const last = i >= 0 ? STEPS[i] : null;
                    return (
                      <li key={s.id} className="px-4 py-3" data-surgery={s.tracking_code}>
                        <div className="flex items-start justify-between gap-2">
                          <div><p className="text-sm font-semibold">{hm(s.scheduled_at)} · <Link href={`/bloc/${s.id}`}>{s.patient ? fullName(s.patient) : "Patient"}</Link>{s.urgency === "urgente" && <> <Badge tone="danger">urgence</Badge></>}</p>
                            <p className="text-sm text-ink-2">{s.procedure}{s.surgeon ? ` · ${s.surgeon.full_name}` : ""}</p></div>
                          <span className="font-mono text-xs text-muted" title="Code de suivi de la famille">{s.tracking_code}</span>
                        </div>
                        {/* frise des étapes */}
                        <ol className="mt-2 flex flex-wrap gap-1" aria-label="Étapes">
                          {STEPS.map(([k, l], j) => <li key={k} title={l} className={`h-1.5 w-6 rounded-full ${j <= i ? "bg-primary" : "bg-line"}`}><span className="sr-only">{l} {j <= i ? "fait" : "à venir"}</span></li>)}
                        </ol>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                          <span data-step>{last ? `${last[1]} à ${hm(s[last[0]]!)}` : "Pas encore au bloc"}</span>
                          {d && <Badge tone="danger">{d.kind === "entree" ? `retard ${d.minutes} min` : `dépassement ${d.minutes} min`}</Badge>}
                          {nx === "pacu_in_at" || nx === "pacu_out_at" ? <Link className="ml-auto text-sm font-semibold text-primary" href={`/bloc/sspi#s-${s.id}`}>Ouvrir la SSPI →</Link>
                            : nx && (s.status !== "terminee" || nx.startsWith("pacu")) && <form action={stamp.bind(null, s.id, nx, back)} className="ml-auto"><Submit variant="secondary" className="h-8 px-2 py-0 text-xs" pendingText="…">{LABEL[nx]}</Submit></form>}
                        </div>
                      </li>);
                  })}
                  {!t.items.length && <li className="px-4 py-3 text-sm text-muted">Aucune intervention.</li>}
                </ol>
              </section>);
          })}
        </div>)}
    </>
  );
}
