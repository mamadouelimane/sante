import Link from "next/link";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { CLINICAL } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { DEVICE } from "@/lib/care-safety";
import { VENT, gcs, icuAssess, map, type IcuObs } from "@/lib/icu";

export const dynamic = "force-dynamic";
type A = { id: string; admitted_at: string; ward: { name: string } | null; bed: { room: string | null; number: string | null } | null;
  patient: { first_name: string; last_name: string; file_number: string; birth_date: string | null } | null };
const OBS = "admission_id, observed_at, gcs_e, gcs_v, gcs_m, rass, sys, dia, hr, spo2, temp, rr, vent_mode, fio2, peep, glycemia, intake_ml, output_ml, urine_ml, author:profiles!icu_obs_observed_by_fkey(full_name)";
const ago = (d: string) => { const m = Math.round((Date.now() - +new Date(d)) / 60_000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
const days = (d: string) => Math.floor((Date.now() - +new Date(d)) / 86_400_000);

/**
 * Tableau de réanimation : un lit par carte — gravité (SOFA du jour), ventilation (mode, FiO₂, PEP), sédation (RASS),
 * hémodynamique (PAM, amines), dispositifs invasifs et leur ancienneté, bilan entrées-sorties des 24 h, alertes, fiche du jour faite ou non.
 */
export default async function Page() {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const supabase = await createClient();
  const since = new Date(Date.now() - 24 * 3600_000).toISOString(), today = new Date().toISOString().slice(0, 10);
  const { data: rea } = await supabase.from("wards").select("id").eq("kind", "reanimation").eq("active", true);
  const wardIds = (rea ?? []).map((w) => w.id as string);
  const { data: raw } = wardIds.length ? await supabase.from("admissions").select("id, admitted_at, ward:wards(name), bed:beds(room, number), patient:patients(first_name, last_name, file_number, birth_date)")
    .eq("status", "en_cours").in("ward_id", wardIds).order("admitted_at") : { data: [] };
  const adms = (raw ?? []) as unknown as A[];
  const ids = adms.map((a) => a.id);
  const [{ data: obsRaw }, { data: dayRaw }, { data: devRaw }, { data: fluids }, { data: weights }] = ids.length ? await Promise.all([
    supabase.from("icu_obs").select(OBS).in("admission_id", ids).gte("observed_at", since).order("observed_at"),
    supabase.from("icu_days").select("admission_id, day, sofa, ventilated, cardio").in("admission_id", ids).order("day", { ascending: false }),
    supabase.from("invasive_devices").select("admission_id, kind, inserted_at").in("admission_id", ids).is("removed_at", null),
    supabase.from("fluid_entries").select("admission_id, direction, volume_ml").in("admission_id", ids).gte("at", since),
    supabase.from("vitals").select("admission_id, weight, taken_at").in("admission_id", ids).not("weight", "is", null).order("taken_at", { ascending: false }),
  ]) : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const group = <T extends { admission_id: string }>(rows: T[] | null) => { const m = new Map<string, T[]>(); for (const r of rows ?? []) m.set(r.admission_id, [...(m.get(r.admission_id) ?? []), r]); return m; };
  const O = group(obsRaw as unknown as (IcuObs & { admission_id: string; author: { full_name: string } | null })[]), Dd = group(dayRaw as { admission_id: string; day: string; sofa: number | null; ventilated: boolean | null; cardio: number | null }[]);
  const Dv = group(devRaw as { admission_id: string; kind: string; inserted_at: string }[]), F = group(fluids as { admission_id: string; direction: string; volume_ml: number }[]);
  const W = new Map<string, number>(); for (const w of (weights ?? []) as { admission_id: string; weight: number }[]) if (!W.has(w.admission_id)) W.set(w.admission_id, Number(w.weight));
  const cards = adms.map((a) => {
    const obs = O.get(a.id) ?? [], last = obs[obs.length - 1];
    const { alerts, balance24 } = icuAssess(obs, W.get(a.id) ?? null);
    const fl = F.get(a.id) ?? [];
    const net = balance24.net + fl.reduce((s, f) => s + (f.direction === "entree" ? f.volume_ml : -f.volume_ml), 0);
    const d0 = (Dd.get(a.id) ?? [])[0];
    return { a, obs, last, alerts, net, d0, devices: Dv.get(a.id) ?? [] };
  }).sort((x, y) => y.alerts.filter((z) => z.level === "danger").length - x.alerts.filter((z) => z.level === "danger").length);
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Tableau de réanimation" subtitle={`${adms.length} patient(s) · ${cards.filter((c) => c.alerts.some((z) => z.level === "danger")).length} en alerte · ${cards.filter((c) => c.d0?.day !== today).length} fiche(s) du jour à faire`}
        actions={<Link className="text-sm text-primary" href="/soins/reanimation">Indicateurs</Link>} />
      {!wardIds.length ? <Notice tone="info">Aucune unité de type « réanimation » : indiquez ce type dans les paramètres des unités.</Notice>
        : !adms.length ? <Notice tone="info">Aucun patient en réanimation.</Notice> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-rea>
          {cards.map(({ a, last, alerts, net, d0, devices }) => {
            const grave = alerts.some((z) => z.level === "danger");
            return (
              <article key={a.id} className={`rounded-[var(--radius-card)] border-2 bg-surface p-4 ${grave ? "border-danger" : "border-line"}`} data-lit={a.patient?.file_number}>
                <header className="flex items-start justify-between gap-2">
                  <div><Link href={`/admissions/${a.id}/reanimation`} className="font-semibold">{a.bed ? `Lit ${[a.bed.room, a.bed.number].filter(Boolean).join("-")} · ` : ""}{a.patient ? fullName(a.patient) : "Patient"}</Link>
                    <p className="text-xs text-muted">J{days(a.admitted_at)} · {a.ward?.name}</p></div>
                  {d0?.sofa != null && d0.day === today ? <Badge tone={d0.sofa >= 10 ? "danger" : d0.sofa >= 6 ? "warn" : "info"}>SOFA {d0.sofa}</Badge> : <Badge tone="warn">fiche du jour à faire</Badge>}
                </header>
                {last ? (
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm" data-derniere>
                    <dt className="text-muted">Ventilation</dt><dd>{last.vent_mode ? VENT[last.vent_mode] ?? last.vent_mode : "—"}{last.fio2 ? ` · FiO₂ ${last.fio2} %` : ""}{last.peep ? ` · PEP ${last.peep}` : ""}</dd>
                    <dt className="text-muted">Hémodynamique</dt><dd>{map(last) ? `PAM ${map(last)}` : "—"}{last.hr ? ` · FC ${last.hr}` : ""}{(d0?.cardio ?? 0) >= 2 ? " · amines" : ""}</dd>
                    <dt className="text-muted">Neurologie</dt><dd>{gcs(last) ? `Glasgow ${gcs(last)}` : "—"}{last.rass !== null ? ` · RASS ${last.rass}` : ""}</dd>
                    <dt className="text-muted">Bilan 24 h</dt><dd data-bilan>{net > 0 ? "+" : ""}{net} ml</dd>
                    <dt className="text-muted">Dernière mesure</dt><dd>{dateTimeFr(last.observed_at)} · il y a {ago(last.observed_at)}{last.author && ` · ${last.author.full_name}`}</dd>
                  </dl>) : <p className="mt-2 text-sm text-warn">Aucune surveillance depuis 24 h.</p>}
                {devices.length > 0 && <p className="mt-2 text-xs" data-dispositifs>{devices.map((d) => { const n = days(d.inserted_at), max = DEVICE[d.kind]?.maxDays;
                  return <span key={d.kind + d.inserted_at} className={`mr-2 ${max && n >= max ? "font-semibold text-danger" : ""}`}>{DEVICE[d.kind]?.label ?? d.kind} J{n}</span>; })}</p>}
                {alerts.length > 0 && <ul className="mt-2 text-sm" data-alertes>{alerts.map((z, i) => <li key={i} className={z.level === "danger" ? "font-semibold text-danger" : "text-warn"}>{z.text}</li>)}</ul>}
                <p className="mt-2 flex flex-wrap gap-3 text-xs">
                  <Link className="text-primary" href={`/admissions/${a.id}/reanimation/pancarte`}>Pancarte horaire</Link>
                  {can(staff, CLINICAL) && <Link className="text-primary" href={`/lits/transferts?rea=${a.id}`}>Préparer le transfert</Link>}
                </p>
              </article>);
          })}
        </div>)}
    </>
  );
}
