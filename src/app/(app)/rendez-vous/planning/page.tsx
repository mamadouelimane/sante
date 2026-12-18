import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, timeFr, todayISO } from "@/lib/format";
import { FRONT } from "@/lib/types";
import { addAbsence, cancelAndNotify, removeAbsence } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { absence: "Absence enregistrée.", supprimee: "Absence supprimée.", reporte: "Rendez-vous annulé, patient prévenu par SMS.", annule_sans_sms: "Rendez-vous annulé (pas de numéro valide : prévenir le patient par téléphone)." };
const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monday = (d: string) => { const x = new Date(`${d}T00:00:00Z`); return addDays(d, -((x.getUTCDay() + 6) % 7)); };
const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
type Slot = { doctor_id: string; weekday: number; start_time: string; end_time: string; slot_min: number };
type Abs = { id: string; doctor_id: string; start_date: string; end_date: string; reason: string | null };

/**
 * Planning des vacations de la semaine : pour chaque médecin, ses plages de consultation (paramétrage des rendez-vous en ligne),
 * le remplissage (rendez-vous pris / capacité), ses absences, et les rendez-vous pris sur un jour d'absence, à reporter.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...FRONT, "direction"]);
  const sp = await searchParams;
  const week = monday(/^\d{4}-\d{2}-\d{2}$/.test(sp.semaine ?? "") ? sp.semaine : todayISO());
  const days = DAYS.map((_, i) => addDays(week, i)), end = addDays(week, DAYS.length);
  const supabase = await createClient();
  const [{ data: doctors }, { data: slots }, { data: abs }, { data: appts }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
    supabase.from("booking_slots").select("doctor_id, weekday, start_time, end_time, slot_min").eq("active", true).order("start_time"),
    supabase.from("doctor_absences").select("id, doctor_id, start_date, end_date, reason").gte("end_date", todayISO() < week ? todayISO() : week).order("start_date"),
    supabase.from("appointments").select("id, doctor_id, start_at, status, patient:patients(first_name, last_name, phone, file_number)").gte("start_at", `${week}T00:00:00Z`).lt("start_at", `${end}T00:00:00Z`).neq("status", "annule"),
  ]);
  const S = (slots ?? []) as Slot[], A = (abs ?? []) as Abs[];
  type Ap = { id: string; doctor_id: string; start_at: string; status: string; patient: { first_name: string; last_name: string; phone: string | null; file_number: string } | null };
  const AP = (appts ?? []) as unknown as Ap[];
  const absentOn = (doc: string, d: string) => A.find((a) => a.doctor_id === doc && d >= a.start_date && d <= a.end_date);
  // booking_slots.weekday suit la convention de Date.getUTCDay(), dimanche = 0.
  const dayIdx = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
  const docs = (doctors ?? []).filter((d) => S.some((s) => s.doctor_id === d.id) || AP.some((a) => a.doctor_id === d.id) || A.some((a) => a.doctor_id === d.id));
  const name = (id: string) => (doctors ?? []).find((d) => d.id === id)?.full_name ?? "Médecin";
  const conflicts = AP.filter((a) => a.status === "prevu" && absentOn(a.doctor_id, a.start_at.slice(0, 10)));
  const canEdit = ["admin", "medecin", "accueil"].includes(staff.role);
  const th = "border-b border-line px-2 py-2 text-left text-xs font-semibold text-muted";
  return (
    <>
      <PageHeader title="Planning des vacations" subtitle={`Semaine du ${dateFr(week)} au ${dateFr(days[days.length - 1])}`}
        actions={<div className="flex gap-3 text-sm"><Link className="text-primary" href={`?semaine=${addDays(week, -7)}`}>← Semaine précédente</Link><Link className="text-primary" href="?">Cette semaine</Link><Link className="text-primary" href={`?semaine=${addDays(week, 7)}`}>Semaine suivante →</Link></div>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {conflicts.length > 0 && (
        <Card title={`${conflicts.length} rendez-vous à reporter (médecin absent)`} className="mb-4 border-danger">
          <ul className="divide-y divide-line text-sm" data-a-reporter>
            {conflicts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-rdv={c.id}>
                <span>{dateFr(c.start_at)} {timeFr(c.start_at)} · {c.patient ? fullName(c.patient) : "Patient"} · {name(c.doctor_id)}{!c.patient?.phone && <span className="ml-2"><Badge tone="warn">sans téléphone</Badge></span>}</span>
                {can(staff, FRONT) && <div className="flex flex-wrap items-center gap-2"><Link className="text-primary underline" href={`/rendez-vous/liste-attente?rendezvous=${c.id}`}>Proposer un report</Link><form action={cancelAndNotify.bind(null, week, c.id)}><Submit variant="secondary" className="px-2 py-1" pendingText="…">Annuler et prévenir</Submit></form></div>}
              </li>))}
          </ul>
        </Card>)}
      {!S.length && <Notice tone="info">Aucune plage de consultation : définissez les vacations des médecins dans <Link className="underline" href="/parametres/rendez-vous-en-ligne">Paramètres › Rendez-vous en ligne</Link>.</Notice>}
      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
        <table className="w-full text-sm" data-no-stack data-planning>
          <thead><tr><th className={th}>Médecin</th>{days.map((d, i) => <th key={d} className={th}>{DAYS[i]} {d.slice(8)}/{d.slice(5, 7)}</th>)}</tr></thead>
          <tbody>
            {docs.map((doc) => (
              <tr key={doc.id} className="border-b border-line align-top" data-medecin={doc.full_name}>
                <td className="px-2 py-2 font-medium">{doc.full_name}</td>
                {days.map((d) => {
                  const ab = absentOn(doc.id, d);
                  const plages = S.filter((s) => s.doctor_id === doc.id && s.weekday === dayIdx(d));
                  const cap = plages.reduce((n, s) => n + Math.floor((mins(s.end_time) - mins(s.start_time)) / Math.max(5, s.slot_min)), 0);
                  const booked = AP.filter((a) => a.doctor_id === doc.id && a.start_at.slice(0, 10) === d).length;
                  const rate = cap ? Math.round((100 * booked) / cap) : null;
                  return (
                    <td key={d} className={`px-2 py-2 ${ab ? "bg-danger/10" : ""}`} data-jour={d}>
                      {ab ? <><Badge tone="danger">Absent</Badge>{ab.reason && <span className="block text-xs text-muted">{ab.reason}</span>}{booked > 0 && <span className="block text-xs font-semibold text-danger">{booked} RDV à reporter</span>}</>
                        : plages.length ? <>
                          {plages.map((s) => <span key={s.start_time} className="block text-xs">{s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)}</span>)}
                          <Link href={`/rendez-vous?date=${d}&medecin=${doc.id}`} data-remplissage className={`mt-1 block text-xs font-semibold ${rate !== null && rate >= 100 ? "text-danger" : rate !== null && rate >= 80 ? "text-warn" : "text-ok"}`}>{booked}/{cap} RDV{rate !== null ? ` · ${rate} %` : ""}</Link>
                        </> : booked ? <span className="text-xs text-warn">{booked} RDV hors vacation</span> : <span className="text-xs text-muted">—</span>}
                    </td>);
                })}
              </tr>))}
          </tbody>
        </table>
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {canEdit && (
          <Card title="Déclarer une absence">
            <form action={addAbsence.bind(null, week)} className="grid gap-3 sm:grid-cols-2" data-form-absence>
              <Field label="Médecin"><Select name="doctor_id" required defaultValue=""><option value="" disabled>Choisir</option>{(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select></Field>
              <Field label="Motif (facultatif)"><Input name="reason" placeholder="Congé, formation, mission…" /></Field>
              <Field label="Du"><Input type="date" name="from" required defaultValue={week} /></Field>
              <Field label="Au"><Input type="date" name="to" required defaultValue={week} /></Field>
              <div className="sm:col-span-2"><Submit>Enregistrer l&apos;absence</Submit><p className="mt-1 text-xs text-muted">Aucun nouveau rendez-vous ne pourra être pris sur ces jours ; ceux déjà pris apparaissent « à reporter ».</p></div>
            </form>
          </Card>)}
        <Card title="Absences à venir">
          {!A.length ? <p className="text-sm text-muted">Aucune absence déclarée.</p> : (
            <ul className="divide-y divide-line text-sm" data-absences>{A.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2"><span>{name(a.doctor_id)} · {a.start_date === a.end_date ? dateFr(a.start_date) : `du ${dateFr(a.start_date)} au ${dateFr(a.end_date)}`}{a.reason ? ` · ${a.reason}` : ""}</span>
                {canEdit && <form action={removeAbsence.bind(null, week, a.id)}><Submit variant="ghost" className="px-2 py-1" pendingText="…">Supprimer</Submit></form>}</li>))}</ul>)}
        </Card>
      </div>
    </>
  );
}
