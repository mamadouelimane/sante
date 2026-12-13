import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { DAYS, addDays, dm, hhmm, mondayOf, weekDays, type ShiftType } from "@/lib/roster";
import { HrNav } from "../nav";
import { assign, copyWeek, saveNeed, saveShiftType, seedShifts, unassign } from "./actions";

export const metadata = { title: "Planning et gardes" };
export const dynamic = "force-dynamic";
type A = { id: string; employee_id: string; shift_date: string; starts_at: string; ends_at: string; forced_reason: string | null; note: string | null; shift_type_id: string };
type E = { id: string; first_name: string; last_name: string; job_title: string; department_id: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "rh", "direction", "comptable"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const week = mondayOf(sp.semaine && /^\d{4}-\d{2}-\d{2}$/.test(sp.semaine) ? sp.semaine : todayISO());
  const days = weekDays(week);
  const [{ data: depts }, { data: types }] = await Promise.all([
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.from("shift_types").select("*").order("start_time"),
  ]);
  const dept = (depts ?? []).find((d) => d.id === sp.service)?.id ?? (depts ?? [])[0]?.id ?? "";
  const [{ data: emps }, { data: rows }, { data: needs }, { data: leaves }] = await Promise.all([
    supabase.from("employees").select("id, first_name, last_name, job_title, department_id").eq("status", "actif").order("last_name"),
    supabase.from("roster_assignments").select("id, employee_id, shift_date, starts_at, ends_at, forced_reason, note, shift_type_id").eq("department_id", dept).gte("shift_date", week).lte("shift_date", days[6]),
    supabase.from("staffing_needs").select("shift_type_id, min_count").eq("department_id", dept),
    supabase.from("leaves").select("employee_id, start_date, end_date").eq("status", "approuve").lte("start_date", days[6]).gte("end_date", week),
  ]);
  const st = (types ?? []) as ShiftType[];
  const byType = new Map(st.map((t) => [t.id, t]));
  const as = (rows ?? []) as A[];
  const all = (emps ?? []) as E[];
  const shown = all.filter((e) => e.department_id === dept || as.some((a) => a.employee_id === e.id));
  const need = new Map((needs ?? []).map((n) => [n.shift_type_id, n.min_count]));
  const onLeave = (emp: string, d: string) => (leaves ?? []).some((l) => l.employee_id === emp && d >= l.start_date && d <= l.end_date);
  const edit = can(staff, ["admin", "rh", "direction"]);
  const q = (w: string) => `/rh/planning?semaine=${w}&service=${dept}`;
  return (
    <>
      <PageHeader title="Planning et gardes" subtitle="Postes par service et par semaine : repos de 11 h entre deux postes, congés et effectif minimal contrôlés."
        actions={<Link className="text-sm text-primary" href="/garde">Qui est de garde ?</Link>} />
      <HrNav current="/rh/planning" />
      {sp.ok === "affecte" && <Notice tone="ok">{sp.n} poste(s) attribué(s).</Notice>}
      {sp.ok === "copie" && <Notice tone="ok">{sp.n} poste(s) recopié(s) de la semaine précédente{Number(sp.ign) ? `, ${sp.ign} ignoré(s) (congé, repos ou doublon)` : ""}.</Notice>}
      {sp.ok && ["retire", "effectif", "postes"].includes(sp.ok) && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {sp.refus && <Notice tone="danger"><b>Refusés</b><ul className="mt-1 list-disc pl-5" data-refus>{sp.refus.split("\n").map((x) => <li key={x}>{x}</li>)}</ul></Notice>}
      {sp.avert && <Notice tone="warn"><b>À surveiller</b><ul className="mt-1 list-disc pl-5" data-avert>{sp.avert.split("\n").map((x) => <li key={x}>{x}</li>)}</ul></Notice>}
      {st.length === 0 ? (
        <Card title="Types de poste">
          <p className="mb-3 text-sm">Aucun type de poste. Créez les postes habituels (matin, après-midi, nuit, journée, garde de 24 h, astreinte), puis adaptez-les.</p>
          {edit && <form action={seedShifts.bind(null, week, dept)}><Submit>Créer les postes habituels</Submit></form>}
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3 print:hidden">
            <form className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="semaine" value={week} />
              <Field label="Service"><Select name="service" defaultValue={dept}>{(depts ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
              <Submit variant="secondary" pendingText="…">Afficher</Submit>
            </form>
            <Link className="rounded-lg border border-line px-3 py-2 text-sm" href={q(addDays(week, -7))}>← Semaine précédente</Link>
            <span className="py-2 text-sm font-semibold" data-semaine>Semaine du {dm(week)} au {dm(days[6])}</span>
            <Link className="rounded-lg border border-line px-3 py-2 text-sm" href={q(addDays(week, 7))}>Semaine suivante →</Link>
            {edit && <form action={copyWeek.bind(null, week, dept)}><Submit variant="ghost" pendingText="…">Recopier la semaine précédente</Submit></form>}
          </div>
          <Card>
            <div className="responsive-table overflow-x-auto" role="region" aria-label="Planning hebdomadaire du personnel" tabIndex={0}>
              <table className="w-full min-w-[760px] border-collapse text-sm" data-planning data-no-stack>
                <thead><tr><th className="border-b border-line p-2 text-left">Agent</th>{days.map((d, i) => <th key={d} className={`border-b border-line p-2 text-left ${i >= 5 ? "bg-bg" : ""}`}>{DAYS[i]} {dm(d)}</th>)}</tr></thead>
                <tbody>
                  {shown.length === 0 && <tr><td colSpan={8} className="p-3 text-muted">Aucun agent rattaché à ce service : rattachez-les dans la fiche du personnel, ou attribuez un poste ci-dessous.</td></tr>}
                  {shown.map((e) => (
                    <tr key={e.id} data-agent={e.id}>
                      <td className="border-b border-line p-2"><b>{e.last_name.toUpperCase()} {e.first_name}</b><div className="text-xs text-muted">{e.job_title}</div></td>
                      {days.map((d) => (
                        <td key={d} className="border-b border-line p-1 align-top" data-jour={d}>
                          {onLeave(e.id, d) && <div className="rounded bg-[#f0efec] px-1 text-xs text-muted">Congé</div>}
                          {as.filter((a) => a.employee_id === e.id && a.shift_date === d).map((a) => {
                            const t = byType.get(a.shift_type_id);
                            return (
                              <div key={a.id} className="tint-chip mb-1 flex items-center justify-between gap-1 rounded px-1 text-xs" style={{ background: t?.color }} title={`${t?.label} ${hhmm(a.starts_at)}–${hhmm(a.ends_at)}${a.forced_reason ? ` · dérogation : ${a.forced_reason}` : ""}`} data-poste={t?.code}>
                                <span><b>{t?.code}</b> {hhmm(a.starts_at)}{a.forced_reason && " ⚠"}</span>
                                {edit && <form action={unassign.bind(null, week, dept, a.id)}><button className="px-1 text-muted hover:text-danger" aria-label="Retirer">×</button></form>}
                              </div>
                            );
                          })}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot data-couverture>
                  {st.filter((t) => t.active && need.get(t.id)).map((t) => (
                    <tr key={t.id}>
                      <td className="p-2 text-xs font-semibold">{t.code} · effectif minimal {need.get(t.id)}</td>
                      {days.map((d) => {
                        const n = as.filter((a) => a.shift_date === d && a.shift_type_id === t.id).length, m = need.get(t.id)!;
                        return <td key={d} className={`p-2 text-xs font-semibold ${n < m ? "text-danger" : "text-ok"}`} data-couv={`${t.code}-${d}`}>{n}/{m}{n < m ? " manque" : ""}</td>;
                      })}
                    </tr>
                  ))}
                </tfoot>
              </table>
            </div>
            <p className="mt-2 flex flex-wrap gap-2 text-xs text-muted">{st.filter((t) => t.active).map((t) => <span key={t.id} className="tint-chip rounded px-1" style={{ background: t.color }}><b>{t.code}</b> {t.label} {t.start_time.slice(0, 5)} · {String(t.hours).replace(".", ",")} h{t.on_call ? " (astreinte)" : ""}</span>)}</p>
          </Card>
          {edit && (
            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <Card title="Attribuer un poste" className="lg:col-span-2">
                <form action={assign.bind(null, week, dept)} className="grid gap-3 sm:grid-cols-4" data-attribuer>
                  <Field label="Agent" className="sm:col-span-2"><Select name="employee" required defaultValue="">
                    <option value="">— Choisir —</option>
                    {[...all].sort((a, b) => Number(b.department_id === dept) - Number(a.department_id === dept)).map((e) => <option key={e.id} value={e.id}>{e.last_name.toUpperCase()} {e.first_name} · {e.job_title}</option>)}
                  </Select></Field>
                  <Field label="Poste"><Select name="shift" required defaultValue="">{[<option key="" value="">—</option>, ...st.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.code} · {t.label}</option>)]}</Select></Field>
                  <div />
                  <Field label="Du"><Input type="date" name="from" defaultValue={week} required /></Field>
                  <Field label="Au"><Input type="date" name="to" defaultValue={week} /></Field>
                  <fieldset className="flex flex-wrap items-end gap-2 text-xs sm:col-span-2"><legend className="mb-1 text-sm font-medium">Jours (tous si aucun coché)</legend>
                    {DAYS.map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="dow" value={i} />{d}</label>)}</fieldset>
                  <Field label="Remarque" className="sm:col-span-2"><Input name="note" /></Field>
                  <Field label="Motif de dérogation au repos de 11 h (si nécessaire)" className="sm:col-span-2"><Input name="force" placeholder="Ex. : remplacement d'un agent malade" /></Field>
                  <div className="sm:col-span-4"><Submit>Attribuer</Submit></div>
                </form>
              </Card>
              <Card title="Effectif minimal du service">
                <div className="flex flex-col gap-2" data-effectifs>
                  {st.filter((t) => t.active).map((t) => (
                    <form key={t.id} action={saveNeed.bind(null, week, dept, t.id)} className="flex items-end gap-2">
                      <Field label={`${t.code} · ${t.label}`}><Input name="min" type="number" min={0} max={50} defaultValue={need.get(t.id) ?? 0} className="w-20" /></Field>
                      <Submit variant="ghost" pendingText="…">OK</Submit>
                    </form>
                  ))}
                </div>
              </Card>
              <Card title="Types de poste" className="lg:col-span-3">
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Ajouter ou modifier un type de poste</summary>
                  <form action={saveShiftType.bind(null, week, dept)} className="mt-3 grid gap-3 sm:grid-cols-6" data-type-poste>
                    <Field label="Code"><Input name="code" maxLength={3} required placeholder="N" /></Field>
                    <Field label="Libellé" className="sm:col-span-2"><Input name="label" required placeholder="Nuit" /></Field>
                    <Field label="Début"><Input type="time" name="start" defaultValue="08:00" /></Field>
                    <Field label="Durée (h)"><Input name="hours" defaultValue="8" inputMode="decimal" /></Field>
                    <Field label="Couleur"><Input type="color" name="color" defaultValue="#e7f1fb" /></Field>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="on_call" value="1" /> Astreinte</label>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" value="0" /> Désactiver</label>
                    <div className="sm:col-span-4"><Submit variant="secondary">Enregistrer le type</Submit></div>
                  </form>
                  <p className="mt-2 text-xs text-muted">Un code existant est mis à jour. L&apos;astreinte ne compte pas dans le temps de travail ni dans le repos de 11 h.</p>
                </details>
              </Card>
            </div>
          )}
        </>
      )}
    </>
  );
}
