import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { HrNav } from "../nav";
import { decide, requestSwap, saveWeekly } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { demande: "Demande enregistrée, en attente de validation.", valide: "Remplacement validé : le planning est mis à jour.", refuse: "Demande refusée.", reglage: "Durée de référence enregistrée." };
type As = { id: string; employee_id: string; department_id: string; shift_type_id: string; shift_date: string };
type Em = { id: string; first_name: string; last_name: string; department_id: string | null; status: string };
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monday = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));

/**
 * Remplacements et échanges de gardes (14 prochains jours) : agents en congé encore planifiés, postes sous l'effectif minimal,
 * demandes de remplacement ou d'échange validées par les RH, heures planifiées au-delà de la durée hebdomadaire de référence.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "rh", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO(), end = addDays(today, 14), wk = monday(today);
  const [{ data: as }, { data: em }, { data: lv }, { data: needs }, { data: st }, { data: dp }, { data: sw }, { data: set }] = await Promise.all([
    supabase.from("roster_assignments").select("id, employee_id, department_id, shift_type_id, shift_date").gte("shift_date", today < wk ? today : wk).lt("shift_date", end).order("shift_date"),
    supabase.from("employees").select("id, first_name, last_name, department_id, status").eq("status", "actif").order("last_name"),
    supabase.from("leaves").select("employee_id, start_date, end_date").eq("status", "approuve").lte("start_date", end).gte("end_date", today),
    supabase.from("staffing_needs").select("department_id, shift_type_id, min_count"),
    supabase.from("shift_types").select("id, code, label, hours").eq("active", true),
    supabase.from("departments").select("id, name"),
    supabase.from("roster_swaps").select("id, assignment_id, from_employee_id, to_employee_id, kind, reason, status, created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("roster_settings").select("weekly_hours").maybeSingle(),
  ]);
  const A = (as ?? []) as As[], E = (em ?? []) as Em[], L = lv ?? [], S = st ?? [];
  const name = (id: string) => { const e = E.find((x) => x.id === id); return e ? `${e.first_name} ${e.last_name}` : "—"; };
  const dept = (id: string) => (dp ?? []).find((d) => d.id === id)?.name ?? "";
  const shift = (id: string) => S.find((s) => s.id === id);
  const onLeave = (emp: string, d: string) => L.some((l) => l.employee_id === emp && d >= l.start_date && d <= l.end_date);
  const busy = (emp: string, d: string) => A.some((a) => a.employee_id === emp && a.shift_date === d);
  const pending = new Set((sw ?? []).filter((s) => s.status === "demande").map((s) => s.assignment_id));
  const upcoming = A.filter((a) => a.shift_date >= today);
  const toReplace = upcoming.filter((a) => onLeave(a.employee_id, a.shift_date));
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const gaps = (needs ?? []).flatMap((n) => days.map((d) => ({ n, d, have: upcoming.filter((a) => a.department_id === n.department_id && a.shift_type_id === n.shift_type_id && a.shift_date === d && !onLeave(a.employee_id, d)).length })))
    .filter((g) => g.have < g.n.min_count);
  const candidates = (a: As) => E.filter((e) => e.id !== a.employee_id && !busy(e.id, a.shift_date) && !onLeave(e.id, a.shift_date)).sort((x, y) => Number(y.department_id === a.department_id) - Number(x.department_id === a.department_id));
  const weekly = set?.weekly_hours != null ? Number(set.weekly_hours) : null;
  const week = A.filter((a) => a.shift_date >= wk && a.shift_date < addDays(wk, 7));
  const hours = new Map<string, number>(); for (const a of week) hours.set(a.employee_id, (hours.get(a.employee_id) ?? 0) + Number(shift(a.shift_type_id)?.hours ?? 0));
  const over = weekly === null ? [] : [...hours].filter(([, h]) => h > weekly).sort((x, y) => y[1] - x[1]);
  const label = (a: As) => `${dateFr(a.shift_date)} · ${shift(a.shift_type_id)?.label ?? ""} · ${dept(a.department_id)}`;
  const rh = can(staff, ["admin", "rh", "direction"]);
  return (
    <>
      <PageHeader title="Remplacements et échanges" subtitle="14 prochains jours" />
      <HrNav current="/rh/remplacements" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="Agents en congé encore planifiés" value={toReplace.length} />
        <Stat label="Postes sous l'effectif minimal" value={gaps.length} />
        <Stat label="Demandes en attente" value={pending.size} />
        <Stat label="Agents au-delà de la durée de référence" value={weekly === null ? "non fixée" : over.length} />
      </div>
      <Card title="À remplacer : agents en congé encore planifiés">
        {!toReplace.length ? <p className="text-sm text-muted">Aucun.</p> : (
          <ul className="divide-y divide-line text-sm" data-a-remplacer>{toReplace.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-poste={a.id}>
              <span><b>{name(a.employee_id)}</b> · {label(a)}</span>
              {pending.has(a.id) ? <Badge tone="info">demande en attente</Badge> : rh && (
                <form action={requestSwap.bind(null, "remplacement")} className="flex gap-2">
                  <input type="hidden" name="assignment_id" value={a.id} />
                  <Select name="to_employee_id" defaultValue="" className="w-56">{[<option key="" value="" disabled>Remplaçant disponible</option>, ...candidates(a).map((e) => <option key={e.id} value={e.id}>{e.first_name} {e.last_name}{e.department_id === a.department_id ? "" : ` (${dept(e.department_id ?? "")})`}</option>)]}</Select>
                  <Submit variant="secondary" className="px-2 py-1" pendingText="…">Proposer</Submit>
                </form>)}
            </li>))}</ul>)}
      </Card>
      <Card title="Postes sous l'effectif minimal" className="mt-4">
        {!gaps.length ? <p className="text-sm text-muted">Tous les postes sont couverts.</p> : (
          <ul className="grid gap-1 text-sm sm:grid-cols-2" data-trous>{gaps.slice(0, 60).map((g) => (
            <li key={`${g.n.department_id}${g.n.shift_type_id}${g.d}`}><Link className="text-primary" href={`/rh/planning?service=${g.n.department_id}&semaine=${monday(g.d)}`}>{dateFr(g.d)} · {dept(g.n.department_id)} · {shift(g.n.shift_type_id)?.label}</Link> : {g.have}/{g.n.min_count}</li>))}</ul>)}
      </Card>
      <Card title="Demandes de remplacement et d'échange" className="mt-4">
        <ul className="divide-y divide-line text-sm" data-demandes>{(sw ?? []).map((s) => { const a = A.find((x) => x.id === s.assignment_id);
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-demande={s.id}>
              <span>{s.kind === "echange" ? "Échange" : "Remplacement"} · {name(s.from_employee_id)} → <b>{name(s.to_employee_id)}</b>{a ? ` · ${label(a)}` : ""}{s.reason ? ` · ${s.reason}` : ""}</span>
              {s.status === "demande" ? rh && <span className="flex gap-2"><form action={decide.bind(null, s.id, true)}><Submit variant="secondary" className="px-2 py-1" pendingText="…">Valider</Submit></form><form action={decide.bind(null, s.id, false)}><Submit variant="ghost" className="px-2 py-1" pendingText="…">Refuser</Submit></form></span>
                : <Badge tone={s.status === "valide" ? "ok" : "neutral"}>{s.status === "valide" ? "validé" : "refusé"}</Badge>}
            </li>); })}</ul>
        {!(sw ?? []).length && <p className="text-sm text-muted">Aucune demande.</p>}
        {rh && upcoming.length > 0 && (
          <form action={requestSwap.bind(null, "echange")} className="mt-3 flex flex-wrap items-end gap-2" data-form-echange>
            <Select name="assignment_id" defaultValue="" className="w-80">{[<option key="" value="" disabled>Poste à céder</option>, ...upcoming.filter((a) => !pending.has(a.id)).map((a) => <option key={a.id} value={a.id}>{name(a.employee_id)} · {label(a)}</option>)]}</Select>
            <Select name="to_employee_id" defaultValue="" className="w-56">{[<option key="" value="" disabled>Agent qui le reprend</option>, ...E.map((e) => <option key={e.id} value={e.id}>{e.first_name} {e.last_name}</option>)]}</Select>
            <Input name="reason" placeholder="Motif" className="w-48" /><Submit variant="secondary" className="px-2 py-1" pendingText="…">Demander un échange</Submit>
          </form>)}
      </Card>
      <Card title={`Heures planifiées cette semaine${weekly !== null ? ` (référence ${String(weekly).replace(".", ",")} h)` : ""}`} className="mt-4">
        {weekly === null ? <p className="text-sm text-muted">Indiquez la durée hebdomadaire de référence de l&apos;établissement pour repérer les heures au-delà.</p>
          : !over.length ? <p className="text-sm text-muted">Aucun agent au-delà de la durée de référence.</p>
          : <ul className="text-sm" data-heures>{over.map(([e, h]) => <li key={e}>{name(e)} : {String(h).replace(".", ",")} h <span className="font-semibold text-warn">(+{String(Math.round((h - weekly) * 10) / 10).replace(".", ",")} h)</span></li>)}</ul>}
        {can(staff, ["admin", "rh"]) && (
          <form action={saveWeekly} className="mt-3 flex items-end gap-2" data-form-reference><Field label="Durée hebdomadaire de référence (h)"><Input name="weekly_hours" defaultValue={weekly ?? ""} className="w-28" /></Field><Submit variant="ghost" className="px-2 py-1">Enregistrer</Submit></form>)}
      </Card>
    </>
  );
}
