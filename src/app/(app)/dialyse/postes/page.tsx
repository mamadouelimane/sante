import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { CLINICAL } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, todayISO } from "@/lib/format";
import { DAYS, SHIFT } from "@/lib/blood";
import { addMachine, assign, makeup, reassignSession, toggleMachine } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { reaffectee: "Séance réaffectée.", generateur: "Générateur ajouté.", hors_service: "Générateur mis hors service.", remis: "Générateur remis en service.", place: "Patient placé sur son générateur.", rattrapage: "Séance de rattrapage programmée." };
type E = { id: string; days: number[]; shift: string; hbsag: string | null; patient: { first_name: string; last_name: string } | null };
type M = { id: string; code: string; room: string | null; isolation: boolean; active: boolean };
type Sl = { machine_id: string; weekday: number; shift: string; enrollment_id: string };
type Ab = { id: string; day: string; shift: string; enrollment_id: string; patient: { first_name: string; last_name: string } | null };

/**
 * Postes de dialyse : générateurs (dédiés aux porteurs de l'AgHBs ou non), plan d'occupation par jour et par série, patients à placer,
 * séances manquées des 30 derniers jours avec rattrapage, patients aux absences répétées.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO(), since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: ms }, { data: sl }, { data: en }, { data: ab }, { data: mk }] = await Promise.all([
    supabase.from("dialysis_machines").select("id, code, room, isolation, active").order("code"),
    supabase.from("dialysis_machine_slots").select("machine_id, weekday, shift, enrollment_id"),
    supabase.from("dialysis_patients").select("id, days, shift, hbsag, patient:patients(first_name, last_name)").eq("active", true),
    supabase.from("dialysis_sessions").select("id, day, shift, enrollment_id, patient:patients(first_name, last_name)").eq("status", "absent").gte("day", since).order("day", { ascending: false }),
    supabase.from("dialysis_sessions").select("incidents, enrollment_id").like("incidents", "Rattrapage de la séance du %"),
  ]);
  const M = (ms ?? []) as M[], S = (sl ?? []) as Sl[], EN = (en ?? []) as unknown as E[], AB = (ab ?? []) as unknown as Ab[];
  const offlineCodes = M.filter((m) => !m.active).map((m) => m.code);
  const { data: impacted, error: impactedError } = offlineCodes.length
    ? await supabase.from("dialysis_sessions").select("id, day, shift, enrollment_id, machine")
        .eq("status", "prevue").gte("day", today).in("machine", offlineCodes).order("day").limit(100)
    : { data: [], error: null };
  const who = (id: string) => { const e = EN.find((x) => x.id === id); return e?.patient ? fullName(e.patient) : "?"; };
  const placed = new Set(S.map((s) => s.enrollment_id));
  const toPlace = EN.filter((e) => !placed.has(e.id));
  const days = [1, 2, 3, 4, 5, 6], shifts = Object.keys(SHIFT);
  const free = M.filter((m) => m.active).length * days.length * shifts.length - S.filter((s) => M.find((m) => m.id === s.machine_id)?.active).length;
  const doneMk = new Set((mk ?? []).map((x) => `${x.enrollment_id}|${String(x.incidents).slice(-10)}`));
  const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const count = (enr: string) => AB.filter((a) => a.enrollment_id === enr).length;
  const th = "border border-line px-1 py-1 text-center text-xs";
  return (
    <>
      <PageHeader title="Postes de dialyse" subtitle="Générateurs, plan des postes et séances manquées" actions={<Link className="text-sm text-primary" href="/dialyse">Hémodialyse</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {impactedError && <Notice tone="danger">Impossible de vérifier les séances concernées.</Notice>}
      {!!impacted?.length && <Card title="Séances sur des générateurs hors service" className="mb-4">
        <ul className="divide-y divide-line">
          {impacted.map((session) => {
            const enrollment = EN.find((entry) => entry.id === session.enrollment_id);
            const alternatives = M.filter((machine) => machine.active && enrollment
              && machine.isolation === (enrollment.hbsag === "positif")
              && !S.some((slot) => slot.machine_id === machine.id && slot.shift === session.shift
                && slot.weekday === (new Date(session.day).getUTCDay() || 7)
                && slot.enrollment_id !== session.enrollment_id));
            return <li key={session.id} className="space-y-2 py-2 text-sm">
              <p>{who(session.enrollment_id)} · {dateFr(session.day)} · {SHIFT[session.shift]} · {session.machine}</p>
              {can(staff, CLINICAL) && (alternatives.length > 0
                ? <form action={reassignSession.bind(null, session.id)} className="flex flex-wrap items-end gap-2">
                  <Field label="Générateur de remplacement"><Select name="machine" required>
                    {alternatives.map((machine) => <option key={machine.id} value={machine.id}>{machine.code}</option>)}
                  </Select></Field>
                  <Field label="Motif"><Input name="reason" required minLength={3} maxLength={300} /></Field>
                  <Submit variant="secondary">Réaffecter la séance</Submit>
                </form> : <p className="text-warn">Aucun poste compatible affiché pour cette série.</p>)}
            </li>;
          })}
        </ul>
      </Card>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4" data-kpi>
        <Stat label="Générateurs en service" value={M.filter((m) => m.active).length} />
        <Stat label="Postes libres (semaine)" value={Math.max(0, free)} />
        <Stat label="Patients à placer" value={toPlace.length} />
        <Stat label="Séances manquées (30 j)" value={AB.length} />
      </div>
      {!M.length && <Notice tone="info">Déclarez les générateurs du service pour construire le plan des postes.</Notice>}
      {toPlace.length > 0 && M.length > 0 && (
        <Card title="Patients à placer sur un générateur" className="mb-4">
          <ul className="divide-y divide-line text-sm" data-a-placer>{toPlace.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-inscrit={e.id}>
              <span>{e.patient ? fullName(e.patient) : ""} · {e.days.map((d) => DAYS[d]).join(", ")} · {SHIFT[e.shift]}{e.hbsag === "positif" && <span className="ml-2"><Badge tone="danger">AgHBs +</Badge></span>}</span>
              <form action={assign.bind(null, e.id)} className="flex gap-2">
                <Select name="machine_id" className="w-40" defaultValue={M.find((m) => m.active && m.isolation === (e.hbsag === "positif"))?.id ?? ""}>{M.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.code}{m.isolation ? " (isolement)" : ""}</option>)}</Select>
                <Submit variant="secondary" className="px-2 py-1" pendingText="…">Placer</Submit>
              </form>
            </li>))}</ul>
        </Card>)}
      {M.length > 0 && (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
          <table className="w-full border-collapse text-sm" data-no-stack data-plan-postes>
            <thead>
              <tr><th className={th} rowSpan={2}>Générateur</th>{days.map((d) => <th key={d} className={th} colSpan={shifts.length}>{DAYS[d]}</th>)}</tr>
              <tr>{days.flatMap((d) => shifts.map((s) => <th key={`${d}${s}`} className={`${th} font-normal text-muted`}>{SHIFT[s].slice(0, 5)}</th>))}</tr>
            </thead>
            <tbody>{M.map((m) => (
              <tr key={m.id} data-generateur={m.code} className={m.active ? "" : "opacity-50"}>
                <th className={`${th} text-left`}>{m.code}{m.isolation && <span className="ml-1"><Badge tone="danger">isolement</Badge></span>}{!m.active && <span className="block text-muted">hors service</span>}
                  <form action={toggleMachine.bind(null, m.id, !m.active)}><Submit variant="ghost" className="px-1 py-0 text-[11px]" pendingText="…">{m.active ? "Mettre hors service" : "Remettre en service"}</Submit></form></th>
                {days.flatMap((d) => shifts.map((s) => { const x = S.find((y) => y.machine_id === m.id && y.weekday === d && y.shift === s);
                  return <td key={`${d}${s}`} className={`${th} ${x ? "bg-primary/10" : ""}`} data-poste={`${d}-${s}`}>{x ? who(x.enrollment_id) : ""}</td>; }))}
              </tr>))}</tbody>
          </table>
        </div>)}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="Séances manquées (30 jours)" className="lg:col-span-2">
          {!AB.length ? <p className="text-sm text-muted">Aucune.</p> : (
            <ul className="divide-y divide-line text-sm" data-manquees>{AB.map((a) => {
              const n = count(a.enrollment_id), done = doneMk.has(`${a.enrollment_id}|${dmy(a.day)}`);
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-seance={a.id}>
                  <span>{a.patient ? fullName(a.patient) : ""} · {dateFr(a.day)} · {SHIFT[a.shift]}{n >= 2 && <span className="ml-2"><Badge tone="danger">{n} absences en 30 j</Badge></span>}</span>
                  {done ? <Badge tone="ok">rattrapage programmé</Badge> : (
                    <form action={makeup.bind(null, a.id)} className="flex gap-2">
                      <Input name="day" type="date" min={today} required aria-label="Date du rattrapage" className="w-40" />
                      <Select name="shift" defaultValue={a.shift} className="w-32">{shifts.map((s) => <option key={s} value={s}>{SHIFT[s]}</option>)}</Select>
                      <Submit variant="secondary" className="px-2 py-1" pendingText="…">Programmer un rattrapage</Submit>
                    </form>)}
                </li>);
            })}</ul>)}
        </Card>
        <Card title="Ajouter un générateur">
          <form action={addMachine} className="grid gap-2" data-form-generateur>
            <Input name="code" placeholder="Code (ex. G7)" required /><Input name="room" placeholder="Salle" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isolation" /> Dédié aux porteurs de l&apos;AgHBs (isolement)</label>
            <Submit variant="secondary">Ajouter</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
