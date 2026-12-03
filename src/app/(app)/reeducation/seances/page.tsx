import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, timeFr, todayISO } from "@/lib/format";
import { markSession, prescribe, scheduleSeries } from "./actions";

export const dynamic = "force-dynamic";
const KIND: Record<string, string> = { kinesitherapie: "Kinésithérapie", ergotherapie: "Ergothérapie", orthophonie: "Orthophonie", psychomotricite: "Psychomotricité", autre: "Autre" };
const WD = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
type Pr = { id: string; plan_id: string; kind: string; sessions: number; created_at: string; plan: { patient: { first_name: string; last_name: string } | null } | null };
type Se = { id: string; prescription_id: string; scheduled_at: string; duration_min: number; therapist_id: string | null; area: string | null; status: string };
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

/** Séances de rééducation : agenda du jour par thérapeute et plateau, prescriptions et séries de séances, assiduité, objectifs. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date : todayISO();
  const supabase = await createClient();
  const [{ data: pr }, { data: se }, { data: plans }, { data: staffs }, { data: goals }] = await Promise.all([
    supabase.from("rehab_prescriptions").select("id, plan_id, kind, sessions, created_at, plan:rehab_plans(patient:patients(first_name, last_name))").order("created_at", { ascending: false }),
    supabase.from("rehab_sessions").select("id, prescription_id, scheduled_at, duration_min, therapist_id, area, status"),
    supabase.from("rehab_plans").select("id, condition, patient:patients(first_name, last_name)").eq("status", "en_cours"),
    supabase.from("profiles").select("id, full_name").eq("active", true).in("role", ["medecin", "infirmier", "admin"]).order("full_name"),
    supabase.from("rehab_goals").select("plan_id, status"),
  ]);
  const P = (pr ?? []) as unknown as Pr[], S = (se ?? []) as Se[];
  const name = (id: string | null) => (staffs ?? []).find((s) => s.id === id)?.full_name ?? "Sans thérapeute";
  const today = S.filter((s) => s.scheduled_at.slice(0, 10) === day && s.status !== "annulee").sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
  const byT = [...new Set(today.map((s) => s.therapist_id))];
  const who = (presc: string) => { const p = P.find((x) => x.id === presc); return p?.plan?.patient ? fullName(p.plan.patient) : "Patient"; };
  const edit = can(staff, ["admin", "medecin", "infirmier"]);
  const OK: Record<string, string> = { prescrit: "Prescription enregistrée.", planifie: `${sp.n ?? 0} séance(s) planifiée(s).`, faite: "Séance notée faite.", absent: "Absence notée." };
  return (
    <>
      <PageHeader title="Séances de rééducation" subtitle={dateFr(day)}
        actions={<div className="flex gap-3 text-sm"><Link className="text-primary" href={`?date=${addDays(day, -1)}`}>← Veille</Link><Link className="text-primary" href="?">Aujourd&apos;hui</Link><Link className="text-primary" href={`?date=${addDays(day, 1)}`}>Lendemain →</Link><Link className="text-primary" href="/reeducation">Plans</Link></div>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title={`Agenda du jour (${today.length} séance(s))`}>
        {!today.length ? <p className="text-sm text-muted">Aucune séance ce jour.</p> : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-agenda>{byT.map((t) => (
            <div key={t ?? "x"} className="rounded-lg bg-bg p-2" data-therapeute={name(t)}>
              <p className="mb-1 text-xs font-semibold text-muted">{name(t)}</p>
              <ul className="grid gap-1 text-sm">{today.filter((s) => s.therapist_id === t).map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-1" data-seance={s.id}>
                  <span><b>{timeFr(s.scheduled_at)}</b> · {who(s.prescription_id)} · {KIND[P.find((p) => p.id === s.prescription_id)?.kind ?? "autre"]}{s.area ? ` · ${s.area}` : ""}</span>
                  {s.status === "prevue" && edit ? <span className="flex gap-1">
                    <form action={markSession.bind(null, day, s.id, "faite")}><Submit variant="ghost" className="px-1 py-0.5 text-xs" pendingText="…">Faite</Submit></form>
                    <form action={markSession.bind(null, day, s.id, "absent")}><Submit variant="ghost" className="px-1 py-0.5 text-xs" pendingText="…">Absent</Submit></form></span>
                    : <Badge tone={s.status === "faite" ? "ok" : s.status === "absent" ? "danger" : "info"}>{s.status === "faite" ? "faite" : s.status === "absent" ? "absent" : "prévue"}</Badge>}
                </li>))}</ul>
            </div>))}</div>)}
      </Card>
      <Card title="Prescriptions de séances" className="mt-4">
        <ul className="divide-y divide-line text-sm" data-prescriptions>{P.map((p) => {
          const mine = S.filter((s) => s.prescription_id === p.id && s.status !== "annulee");
          const done = mine.filter((s) => s.status === "faite").length, abs = mine.filter((s) => s.status === "absent").length;
          const g = (goals ?? []).filter((x) => x.plan_id === p.plan_id), ga = g.filter((x) => x.status === "atteint").length;
          return (
            <li key={p.id} className="py-2" data-prescription={p.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><Link className="font-medium text-primary" href={`/reeducation/${p.plan_id}`}>{p.plan?.patient ? fullName(p.plan.patient) : ""}</Link> · {KIND[p.kind]} · <span data-progression>{done}/{p.sessions} faite(s) · {mine.length} planifiée(s)</span>
                  {done + abs > 0 && <span data-assiduite> · assiduité {Math.round((100 * done) / (done + abs))} %</span>}{g.length > 0 && ` · objectifs atteints ${ga}/${g.length}`}</span>
                {abs >= 2 && <Badge tone="danger">{abs} absences</Badge>}
              </div>
              {edit && mine.length < p.sessions && (
                <form action={scheduleSeries.bind(null, day, p.id)} className="mt-2 flex flex-wrap items-end gap-2" data-serie>
                  <Field label="À partir du"><Input name="start" type="date" min={todayISO()} defaultValue={todayISO() > day ? todayISO() : day} required /></Field>
                  <Field label="Heure"><Input name="time" type="time" defaultValue="09:00" required /></Field>
                  <fieldset className="flex gap-1 text-xs">{WD.map((w, i) => <label key={w} className="flex items-center gap-0.5"><input type="checkbox" name="wd" value={i + 1} />{w}</label>)}</fieldset>
                  <Select name="therapist_id" defaultValue="" className="w-44"><option value="">Thérapeute</option>{(staffs ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select>
                  <Input name="area" placeholder="Plateau (gymnase…)" className="w-36" /><Input name="duration" type="number" defaultValue={30} className="w-20" aria-label="Durée (min)" />
                  <Submit variant="secondary" className="px-2 py-1" pendingText="…">Planifier les {p.sessions - mine.length} séance(s)</Submit>
                </form>)}
            </li>);
        })}</ul>
        {!P.length && <p className="text-sm text-muted">Aucune prescription.</p>}
      </Card>
      {edit && (
        <Card title="Prescrire des séances" className="mt-4 max-w-2xl">
          <form action={prescribe.bind(null, day)} className="grid gap-2 sm:grid-cols-2" data-form-prescription>
            <Select name="plan_id" required defaultValue="">{[<option key="" value="" disabled>Plan de rééducation</option>, ...(plans ?? []).map((p) => <option key={p.id} value={p.id}>{(p.patient as unknown as { first_name: string; last_name: string } | null) ? fullName(p.patient as unknown as { first_name: string; last_name: string }) : ""} · {p.condition}</option>)]}</Select>
            <Select name="kind" defaultValue="kinesitherapie">{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            <Input name="sessions" type="number" min={1} max={200} placeholder="Nombre de séances" required /><Input name="note" placeholder="Consignes" />
            <div className="sm:col-span-2"><Submit>Prescrire</Submit></div>
          </form>
        </Card>)}
    </>
  );
}
