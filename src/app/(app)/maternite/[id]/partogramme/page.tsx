import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { LIQUOR, activePhase, assess, lineAt, type Obs } from "@/lib/partograph";
import { addObs, closeLabour, openLabour } from "./actions";
import { PregnancyNav } from "../../preg-nav";
import { LcgView } from "./lcg";

export const metadata = { title: "Partogramme" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { ouvert: "Partogramme ouvert.", mesure: "Mesure enregistrée.", clos: "Partogramme clos." };
const ISSUE: Record<string, string> = { en_cours: "En cours", accouchee: "Accouchement par voie basse", cesarienne: "Césarienne", transferee: "Transférée", interrompu: "Interrompu" };
const H = 3600e3;
const local = (d = new Date()) => d.toISOString().slice(0, 16);

/** Cervicographe : dilatation (×), descente (○), lignes d'alerte et d'action, sur 12 h à partir de l'ouverture. */
function Cervicograph({ obs, start }: { obs: Obs[]; start: number }) {
  const W = 640, Hh = 260, L = 36, T = 10, PW = W - L - 10, PH = Hh - T - 30;
  const span = Math.max(12, Math.ceil((Math.max(Date.now(), ...obs.map((o) => +new Date(o.observed_at))) - start) / H) + 1);
  const x = (t: number) => L + ((t - start) / (span * H)) * PW, y = (c: number) => T + PH - (c / 10) * PH;
  const ap = activePhase(obs);
  const pts = obs.filter((o) => o.cervix_cm !== null), des = obs.filter((o) => o.descent_fifths !== null);
  const line = (shift: number) => ap && <line x1={x(ap.t0 + shift * H)} y1={y(ap.c0)} x2={x(ap.t0 + (10 - ap.c0 + shift) * H)} y2={y(10)} />;
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} className="w-full" role="img" aria-label="Cervicographe" data-cervicographe>
      {Array.from({ length: 11 }, (_, c) => <g key={c}><line x1={L} x2={L + PW} y1={y(c)} y2={y(c)} stroke="#e5e7eb" /><text x={L - 6} y={y(c) + 4} fontSize="10" textAnchor="end" fill="#6b7280">{c}</text></g>)}
      {Array.from({ length: span + 1 }, (_, h) => <g key={h}><line y1={T} y2={T + PH} x1={x(start + h * H)} x2={x(start + h * H)} stroke="#f1f5f9" /><text x={x(start + h * H)} y={Hh - 12} fontSize="10" textAnchor="middle" fill="#6b7280">{h}</text></g>)}
      <text x={L + PW} y={Hh - 1} fontSize="10" textAnchor="end" fill="#6b7280">heures</text>
      <g stroke="#d97706" strokeWidth="2" strokeDasharray="6 3">{line(0)}</g>
      <g stroke="#b42318" strokeWidth="2">{line(4)}</g>
      {ap && <><text x={x(ap.t0 + (10 - ap.c0) * H) + 4} y={y(10) + 12} fontSize="10" fill="#d97706">alerte</text><text x={x(ap.t0 + (14 - ap.c0) * H) + 4} y={y(10) + 12} fontSize="10" fill="#b42318">action</text></>}
      <polyline fill="none" stroke="#1d4ed8" strokeWidth="1.5" points={pts.map((o) => `${x(+new Date(o.observed_at))},${y(Number(o.cervix_cm))}`).join(" ")} />
      {pts.map((o, i) => { const cx = x(+new Date(o.observed_at)), cy = y(Number(o.cervix_cm)); return <g key={i} stroke="#1d4ed8" strokeWidth="2"><line x1={cx - 5} y1={cy - 5} x2={cx + 5} y2={cy + 5} /><line x1={cx - 5} y1={cy + 5} x2={cx + 5} y2={cy - 5} /></g>; })}
      {des.map((o, i) => <circle key={i} cx={x(+new Date(o.observed_at))} cy={y(o.descent_fifths! * 2)} r="4" fill="none" stroke="#047857" strokeWidth="2" />)}
    </svg>
  );
}

function FhrChart({ obs, start }: { obs: Obs[]; start: number }) {
  const W = 640, Hh = 140, L = 36, T = 8, PW = W - L - 10, PH = Hh - T - 20;
  const pts = obs.filter((o) => o.fhr !== null);
  const span = Math.max(12, Math.ceil((Math.max(Date.now(), ...obs.map((o) => +new Date(o.observed_at))) - start) / H) + 1);
  const x = (t: number) => L + ((t - start) / (span * H)) * PW, y = (v: number) => T + PH - ((v - 80) / 120) * PH;
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} className="w-full" role="img" aria-label="Bruits du cœur fœtal" data-bcf>
      <rect x={L} width={PW} y={y(160)} height={y(110) - y(160)} fill="#ecfdf5" />
      {[80, 110, 140, 160, 200].map((v) => <g key={v}><line x1={L} x2={L + PW} y1={y(v)} y2={y(v)} stroke="#e5e7eb" /><text x={L - 6} y={y(v) + 4} fontSize="10" textAnchor="end" fill="#6b7280">{v}</text></g>)}
      <polyline fill="none" stroke="#be185d" strokeWidth="1.5" points={pts.map((o) => `${x(+new Date(o.observed_at))},${y(o.fhr!)}`).join(" ")} />
      {pts.map((o, i) => <circle key={i} cx={x(+new Date(o.observed_at))} cy={y(o.fhr!)} r="3" fill={o.fhr! < 110 || o.fhr! > 160 ? "#b42318" : "#be185d"} />)}
    </svg>
  );
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const supabase = await createClient();
  const { data: g } = await supabase.from("pregnancies").select("id, status, lmp, gravida, para, patient:patients(id, first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!g) notFound();
  const p = g.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string };
  const { data: recs } = await supabase.from("labour_records").select("id, started_at, membranes_ruptured_at, status, closed_at, closing_note, tool, companion_name").eq("pregnancy_id", id).order("started_at", { ascending: false });
  const rec = (recs ?? []).find((r) => r.id === sp.suivi) ?? (recs ?? [])[0];
  const { data: obsRows } = rec ? await supabase.from("labour_obs").select("*, who:profiles(full_name)").eq("record_id", rec.id).order("observed_at") : { data: [] };
  const obs = (obsRows ?? []) as (Obs & { id: string; drugs: string | null; note: string | null; who: { full_name: string } | null })[];
  const live = rec?.status === "en_cours";
  const { alerts, due } = rec ? assess(obs, rec.membranes_ruptured_at) : { alerts: [], due: [] };
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  const ap = activePhase(obs);
  const c = [...obs].reverse().find((o) => o.cervix_cm !== null);
  return (
    <>
      <PageHeader title={`${rec?.tool === "partogramme" ? "Partogramme" : "Suivi du travail"} — ${fullName(p)}`} subtitle={`${p.file_number} · G${g.gravida} P${g.para}${rec ? ` · suivi ouvert le ${dateTimeFr(rec.started_at)}` : ""}`}
        actions={<LinkButton variant="secondary" href={`/maternite/${id}`}>Grossesse</LinkButton>} />
      <PregnancyNav id={id} current="travail" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {!live && g.status === "en_cours" && write && (
        <Card title="Ouvrir le suivi du travail">
          <form action={openLabour.bind(null, id)} className="flex flex-wrap items-end gap-3" data-ouvrir>
            <Field label="Outil"><Select name="tool" defaultValue="lcg"><option value="lcg">Guide de soins du travail OMS 2020</option><option value="partogramme">Partogramme classique</option></Select></Field>
            <Field label="Accompagnant (nom)"><Input name="companion" /></Field>
            <Field label="Début du suivi"><Input type="datetime-local" name="started_at" defaultValue={local()} /></Field>
            <Field label="Rupture des membranes (si déjà rompues)"><Input type="datetime-local" name="membranes_at" /></Field>
            <Submit>Ouvrir</Submit>
          </form>
          <p className="mt-2 text-xs text-muted">Heure de Dakar. Le guide OMS 2020 commence la phase active à 5 cm et remplace les lignes d&apos;alerte et d&apos;action par des durées limites à chaque centimètre ; le partogramme classique reste disponible.</p>
        </Card>
      )}
      {rec && rec.tool === "lcg" && <LcgView pregnancyId={id} rec={rec} obs={obs as never} para={g.para} write={write} />}
      {rec && rec.tool !== "lcg" && (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge tone={live ? "primary" : "neutral"}>{ISSUE[rec.status]}</Badge>
            {c && <Badge tone="info">Dernière dilatation : {String(c.cervix_cm).replace(".", ",")} cm</Badge>}
            {ap ? <Badge>Phase active depuis {dateTimeFr(new Date(ap.t0).toISOString())}</Badge> : <Badge tone="warn">Phase de latence (moins de 4 cm)</Badge>}
            {rec.membranes_ruptured_at && <Badge>Membranes rompues le {dateTimeFr(rec.membranes_ruptured_at)}</Badge>}
          </div>
          {live && alerts.length > 0 && <div className="flex flex-col gap-2" data-alertes>{alerts.map((a, i) => <Notice key={i} tone={a.level === "danger" ? "danger" : "warn"}>{a.text}</Notice>)}</div>}
          {live && due.length > 0 && <Notice tone="info"><b>Mesures attendues</b><ul className="mt-1 list-disc pl-5" data-dues>{due.map((d) => <li key={d}>{d}</li>)}</ul></Notice>}
          <Card title="Dilatation du col (×) et descente de la tête (○, en cinquièmes)">
            <Cervicograph obs={obs} start={+new Date(rec.started_at)} />
            <p className="text-xs text-muted">Ligne pointillée orange : alerte (1 cm par heure). Ligne rouge : action (4 h après l&apos;alerte). Abscisse : heures depuis l&apos;ouverture du suivi.</p>
          </Card>
          <Card title="Bruits du cœur fœtal (bpm, zone normale 110 à 160)"><FhrChart obs={obs} start={+new Date(rec.started_at)} /></Card>
          {live && write && (
            <Card title="Nouvelle observation">
              <form action={addObs.bind(null, id, rec.id)} className="grid gap-3 sm:grid-cols-6" data-observation>
                <Field label="Heure" className="sm:col-span-2"><Input type="datetime-local" name="observed_at" defaultValue={local()} /></Field>
                <Field label="BCF (bpm)"><Input name="fhr" inputMode="numeric" /></Field>
                <Field label="Liquide"><Select name="liquor" defaultValue=""><option value="">—</option>{Object.entries(LIQUOR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Modelage"><Select name="moulding" defaultValue=""><option value="">—</option>{[0, 1, 2, 3].map((m) => <option key={m} value={m}>{m === 0 ? "0" : "+".repeat(m)}</option>)}</Select></Field>
                <Field label="Dilatation (cm)"><Input name="cervix" inputMode="decimal" /></Field>
                <Field label="Descente (/5)"><Select name="descent" defaultValue=""><option value="">—</option>{[5, 4, 3, 2, 1, 0].map((d) => <option key={d} value={d}>{d}/5</option>)}</Select></Field>
                <Field label="Contractions / 10 min"><Input name="contr" inputMode="numeric" /></Field>
                <Field label="Durée (s)"><Input name="contr_secs" inputMode="numeric" /></Field>
                <Field label="Ocytocine (gouttes/min)"><Input name="oxy" inputMode="numeric" /></Field>
                <Field label="Pouls"><Input name="pulse" inputMode="numeric" /></Field>
                <Field label="TA systolique"><Input name="sys" inputMode="numeric" /></Field>
                <Field label="TA diastolique"><Input name="dia" inputMode="numeric" /></Field>
                <Field label="Température (°C)"><Input name="temp" inputMode="decimal" /></Field>
                <Field label="Protéinurie"><Select name="prot" defaultValue=""><option value="">—</option>{["neg", "traces", "+", "++", "+++"].map((v) => <option key={v} value={v}>{v === "neg" ? "négative" : v}</option>)}</Select></Field>
                <Field label="Acétonurie"><Select name="acet" defaultValue=""><option value="">—</option>{["neg", "traces", "+", "++", "+++"].map((v) => <option key={v} value={v}>{v === "neg" ? "négative" : v}</option>)}</Select></Field>
                <Field label="Médicaments, perfusions" className="sm:col-span-3"><Input name="drugs" /></Field>
                <Field label="Remarque" className="sm:col-span-3"><Input name="note" /></Field>
                <div className="sm:col-span-6"><Submit>Enregistrer la mesure</Submit></div>
              </form>
            </Card>
          )}
          <Card title={`Observations (${obs.length})`}>
            {obs.length === 0 ? <p className="text-sm text-muted">Aucune observation.</p> : (
              <Table head={["Heure", "BCF", "Liquide", "Col", "Descente", "CU/10 min", "Ocytocine", "Pouls", "TA", "T°", "Urines", "Par"]}>
                {obs.map((o) => (
                  <tr key={o.id} data-obs>
                    <Td>{dateTimeFr(o.observed_at)}</Td>
                    <Td className={o.fhr !== null && (o.fhr < 110 || o.fhr > 160) ? "font-semibold text-danger" : ""}>{o.fhr ?? "—"}</Td>
                    <Td>{o.liquor ?? "—"}{o.moulding ? ` · ${"+".repeat(o.moulding)}` : ""}</Td>
                    <Td>{o.cervix_cm !== null ? `${String(o.cervix_cm).replace(".", ",")} cm` : "—"}</Td>
                    <Td>{o.descent_fifths !== null ? `${o.descent_fifths}/5` : "—"}</Td>
                    <Td>{o.contractions_10min ?? "—"}{o.contraction_secs ? ` × ${o.contraction_secs} s` : ""}</Td>
                    <Td>{o.oxytocin_drops ?? "—"}</Td>
                    <Td>{o.maternal_pulse ?? "—"}</Td>
                    <Td>{o.bp_sys ? `${o.bp_sys}/${o.bp_dia}` : "—"}</Td>
                    <Td>{o.temp !== null ? String(o.temp).replace(".", ",") : "—"}</Td>
                    <Td className="text-xs">{[o.urine_protein && `prot ${o.urine_protein}`, o.urine_acetone && `acét ${o.urine_acetone}`].filter(Boolean).join(" · ") || "—"}</Td>
                    <Td className="text-xs">{o.who?.full_name ?? "—"}{(o.drugs || o.note) && <div className="text-muted">{[o.drugs, o.note].filter(Boolean).join(" · ")}</div>}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          {live && write && (
            <Card title="Clore le partogramme">
              <form action={closeLabour.bind(null, id, rec.id)} className="flex flex-wrap items-end gap-3" data-clore>
                <Field label="Issue"><Select name="status" defaultValue="accouchee">{Object.entries(ISSUE).filter(([k]) => k !== "en_cours").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Remarque (obligatoire si transfert ou interruption)" className="min-w-72 flex-1"><Input name="note" /></Field>
                <Submit variant="secondary">Clore</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">Après un accouchement, enregistrez-le sur la page de la grossesse (nouveau-né, délivrance, pertes sanguines).</p>
            </Card>
          )}
          {!live && rec.closing_note && <p className="text-sm text-muted">Clos le {dateTimeFr(rec.closed_at!)} : {rec.closing_note}</p>}
        </div>
      )}
    </>
  );
}
