import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, todayISO } from "@/lib/format";
import { ACCESS, DAYS, SHIFT } from "@/lib/blood";
import { enroll, planWeek, saveSerology, sessionAction } from "./actions";

export const metadata = { title: "Hémodialyse" };
const ST: Record<string, { l: string; t: "info" | "warn" | "ok" | "neutral" | "danger" }> = { prevue: { l: "Prévue", t: "info" }, en_cours: { l: "En cours", t: "warn" }, terminee: { l: "Terminée", t: "ok" }, absent: { l: "Absent", t: "danger" }, annulee: { l: "Annulée", t: "neutral" } };
const inp = "w-24 rounded border border-line px-2 py-1 text-xs";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const vue = sp.vue === "patients" ? "patients" : "planning";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour : todayISO();
  const d = new Date(`${day}T12:00:00Z`);
  const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
  const shift = (n: number) => new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10);
  const supabase = await createClient();
  const month0 = `${day.slice(0, 7)}-01`;
  const [{ data: sessions }, { data: enrolled }, { data: monthS }] = await Promise.all([
    supabase.from("dialysis_sessions").select("*, patient:patients(first_name, last_name, file_number), enr:dialysis_patients(dry_weight, vascular_access, isolation)").eq("day", day).order("shift"),
    supabase.from("dialysis_patients").select("*, patient:patients(first_name, last_name, file_number)").eq("active", true).order("created_at"),
    supabase.from("dialysis_sessions").select("status, pre_weight, post_weight, ktv").gte("day", month0).lte("day", day),
  ]);
  const ms = monthS ?? [];
  const done = ms.filter((s) => s.status === "terminee");
  const ktv = done.filter((s) => s.ktv).map((s) => Number(s.ktv));
  const care = can(staff, ["admin", "medecin", "infirmier"]);
  type S = { id: string; shift: string; status: string; machine: string | null; pre_weight: number | null; post_weight: number | null; pre_bp: string | null; post_bp: string | null; uf_ml: number | null; duration_min: number | null; ktv: number | null; incidents: string | null;
    patient: { first_name: string; last_name: string; file_number: string }; enr: { dry_weight: number | null; vascular_access: string; isolation: boolean } };
  return (
    <>
      <PageHeader title="Hémodialyse" subtitle="Patients suivis, planning des séances et paramètres de dialyse" actions={<><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/dialyse/postes">Postes et séances manquées</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/dialyse/indicateurs">Indicateurs</Link></>} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice></div>}
      {sp.ok && <div className="mb-4"><Notice tone="ok">{sp.ok === "inscrit" ? "Patient inscrit en dialyse." : sp.ok}</Notice></div>}
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Patients suivis" value={(enrolled ?? []).length} />
        <Stat label="Séances faites (mois)" value={done.length} />
        <Stat label="Absences (mois)" value={ms.filter((s) => s.status === "absent").length} />
        <Stat label="Kt/V moyen (mois)" value={ktv.length ? (ktv.reduce((a, b) => a + b, 0) / ktv.length).toFixed(2).replace(".", ",") : "—"} hint="cible ≥ 1,2" />
      </div>
      <nav className="mb-4 flex gap-2">
        <Link href={`/dialyse?jour=${day}`} className={`rounded-full px-3 py-1 text-sm font-semibold ${vue === "planning" ? "bg-primary text-white" : "border border-line"}`}>Planning</Link>
        <Link href="/dialyse?vue=patients" className={`rounded-full px-3 py-1 text-sm font-semibold ${vue === "patients" ? "bg-primary text-white" : "border border-line"}`}>Patients suivis</Link>
      </nav>
      {vue === "planning" ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <Link className="underline" href={`/dialyse?jour=${shift(-1)}`}>← veille</Link><b data-jour={day}>{DAYS[(d.getUTCDay() + 6) % 7 + 1]} {dateFr(day)}</b><Link className="underline" href={`/dialyse?jour=${shift(1)}`}>lendemain →</Link>
            {care && <form action={planWeek.bind(null, monday)}><Submit variant="secondary" className="px-2 py-1 text-xs">Planifier la semaine du {dateFr(monday)}</Submit></form>}
          </div>
          {(["matin", "apres_midi", "soir"] as const).map((sh) => {
            const list = ((sessions ?? []) as unknown as S[]).filter((s) => s.shift === sh);
            return (
              <Card key={sh} title={`${SHIFT[sh]} (${list.length})`} className="mb-4">
                {list.length === 0 ? <p className="text-sm text-muted">Aucune séance.</p> : list.map((s) => {
                  const gain = s.pre_weight && s.enr.dry_weight ? (Number(s.pre_weight) - Number(s.enr.dry_weight)).toFixed(1).replace(".", ",") : null;
                  return (
                    <div key={s.id} id={s.id} className="mb-3 rounded-lg border border-line p-3" data-seance={s.patient.file_number}>
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                        <b>{s.patient.first_name} {s.patient.last_name}</b><span className="text-xs text-muted">{s.patient.file_number} · {ACCESS[s.enr.vascular_access]} · poids sec {s.enr.dry_weight ?? "?"} kg</span>
                        {s.enr.isolation && <Badge tone="warn">Poste isolé</Badge>}<Badge tone={ST[s.status].t}>{ST[s.status].l}</Badge>
                        {s.machine && <span className="text-xs">Générateur {s.machine}</span>}
                      </div>
                      {s.status === "terminee" && (s as unknown as { urr: number | null }).urr != null && <p className="text-xs" data-adequation><Badge tone={Number(s.ktv) >= 1.2 ? "ok" : "danger"}>Kt/V {String(s.ktv ?? "?").replace(".", ",")}</Badge> URR {String((s as unknown as { urr: number }).urr).replace(".", ",")} %</p>}
                      {s.status === "terminee" && <p className="text-xs" data-bilan>Poids {String(s.pre_weight).replace(".", ",")} → {String(s.post_weight).replace(".", ",")} kg{gain ? ` (prise interdialytique ${gain} kg)` : ""} · UF {s.uf_ml ?? "?"} ml · {s.duration_min} min · TA {s.pre_bp ?? "?"} → {s.post_bp ?? "?"}{s.ktv ? ` · Kt/V ${String(s.ktv).replace(".", ",")}` : ""}{s.incidents ? ` · ${s.incidents}` : ""}</p>}
                      {care && s.status === "prevue" && (
                        <form className="flex flex-wrap items-center gap-2">
                          <input name="pre_weight" placeholder="Poids avant (kg)" className={inp} /><input name="pre_bp" placeholder="TA avant" className={inp} />
                          <input name="uf_goal_ml" placeholder="UF visée (ml)" className={inp} /><input name="heparin_iu" placeholder="Héparine (UI)" className={inp} /><input name="machine" placeholder="Générateur" className={inp} />
                          <Submit className="px-2 py-1 text-xs" formAction={sessionAction.bind(null, s.id, day, "debuter")}>Brancher</Submit>
                          <input name="incidents" placeholder="Motif" className={inp} />
                          <Submit variant="ghost" className="px-2 py-1 text-xs" formAction={sessionAction.bind(null, s.id, day, "absent")}>Absent</Submit>
                        </form>
                      )}
                      {care && s.status === "en_cours" && (
                        <form className="flex flex-wrap items-center gap-2">
                          <input name="post_weight" placeholder="Poids après (kg)" className={inp} /><input name="post_bp" placeholder="TA après" className={inp} />
                          <input name="uf_ml" placeholder="UF réalisée (ml)" className={inp} /><input name="duration_min" placeholder="Durée (min)" className={inp} /><input name="ktv" placeholder="Kt/V" className={inp} />
                          <input name="pre_urea" placeholder="Urée avant (mmol/l)" className={inp} /><input name="post_urea" placeholder="Urée après" className={inp} />
                          <select name="access_used" defaultValue="" className="rounded border border-line px-2 py-1 text-xs"><option value="">Abord utilisé…</option><option value="fav">Fistule</option><option value="prothese">Prothèse</option><option value="catheter">Cathéter</option></select>
                          <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="idh" />Hypotension per-dialytique</label>
                          <input name="incidents" placeholder="Incidents (crampes, hypotension…)" className="w-56 rounded border border-line px-2 py-1 text-xs" />
                          <Submit className="px-2 py-1 text-xs" formAction={sessionAction.bind(null, s.id, day, "terminer")}>Débrancher</Submit>
                        </form>
                      )}
                    </div>
                  );
                })}
              </Card>
            );
          })}
        </>
      ) : (
        <>
          {can(staff, ["admin", "medecin"]) && (
            <Card title="Inscrire un patient" className="mb-6">
              <form action={enroll} className="flex flex-wrap items-end gap-3">
                <Field label="N° de dossier"><Input name="file" required /></Field>
                <Field label="Abord vasculaire"><Select name="access" defaultValue="fav">{Object.entries(ACCESS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Date de l'abord"><Input name="access_date" type="date" /></Field>
                <Field label="Poids sec (kg)"><Input name="dry_weight" inputMode="decimal" className="w-24" /></Field>
                <fieldset className="flex gap-2 text-sm"><legend className="mb-1 font-medium">Jours</legend>{DAYS.slice(1).map((l, i) => <label key={l} className="flex items-center gap-1"><input type="checkbox" name="days" value={i + 1} defaultChecked={[1, 3, 5].includes(i + 1)} />{l}</label>)}</fieldset>
                <Field label="Créneau"><Select name="shift" defaultValue="matin">{Object.entries(SHIFT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="isolation" className="h-4 w-4" /> Poste isolé</label>
                <Submit>Inscrire</Submit>
              </form>
            </Card>
          )}
          <Table head={["Patient", "Abord", "Poids sec", "Jours", "Créneau", "Depuis", "Sérologies (6 mois)"]} empty="Aucun patient suivi.">
            {(enrolled ?? []).map((e) => (
              <tr key={e.id} data-inscrit={e.patient.file_number}><Td>{e.patient.first_name} {e.patient.last_name} <span className="text-xs text-muted">{e.patient.file_number}</span>{e.isolation && <> <Badge tone="warn">isolé</Badge></>}</Td>
                <Td>{ACCESS[e.vascular_access]}</Td><Td>{e.dry_weight ?? "—"} kg</Td><Td>{(e.days as number[]).map((x) => DAYS[x]).join(", ")}</Td><Td>{SHIFT[e.shift]}</Td><Td>{dateFr(e.started_on)}</Td>
                <Td>{e.serology_at && new Date(e.serology_at).getTime() >= Date.now() - 180 * 864e5
                  ? <span data-serology="ok">AgHBs {e.hbsag} · VHC {e.hcv} · VIH {e.hiv} · {dateFr(e.serology_at)}</span>
                  : <span data-serology="due" className="font-semibold text-danger">À faire</span>}
                  {care && <form action={saveSerology.bind(null, e.id)} className="mt-1 flex flex-wrap items-center gap-1" data-serology-form>
                    {(["hbsag", "hcv", "hiv"] as const).map((k) => <select key={k} name={k} defaultValue="negatif" className="rounded border border-line px-1 py-1 text-xs" aria-label={k}><option value="negatif">{k.toUpperCase()} −</option><option value="positif">{k.toUpperCase()} +</option></select>)}
                    <input type="date" name="on" className="rounded border border-line px-1 py-1 text-xs" />
                    <Submit variant="ghost" className="px-2 py-1 text-xs" pendingText="…">OK</Submit>
                  </form>}</Td></tr>
            ))}
          </Table>
        </>
      )}
    </>
  );
}
