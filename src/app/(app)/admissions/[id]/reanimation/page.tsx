import Link from "next/link";
import { Badge, Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { dateTimeFr } from "@/lib/format";
import { VENT, gcs, icuAssess, map, type IcuObs } from "@/lib/icu";
import { CareHeader, careContext } from "../care-header";
import { addIcuObs, saveIcuDay } from "../care-actions";

export const metadata = { title: "Surveillance de réanimation" };
export const dynamic = "force-dynamic";
const local = () => new Date().toISOString().slice(0, 16);

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { supabase, a, p, open } = await careContext(id);
  const [{ data: rows }, { data: w }, { data: days }] = await Promise.all([
    supabase.from("icu_obs").select("*, who:profiles(full_name)").eq("admission_id", id).order("observed_at"),
    supabase.from("vitals").select("weight").eq("patient_id", p.id).not("weight", "is", null).order("taken_at", { ascending: false }).limit(1),
    supabase.from("icu_days").select("*").eq("admission_id", id).order("day", { ascending: false }),
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const yes = (v: boolean) => (v ? "✓" : "✗");
  const obs = (rows ?? []) as (IcuObs & { id: string; note: string | null; who: { full_name: string } | null })[];
  const weight = w?.[0]?.weight ? Number(w[0].weight) : null;
  const { alerts, balance24 } = icuAssess(obs, weight);
  const n = (name: string, label: string, extra = "") => <Field label={label}><Input name={name} inputMode="decimal" className={extra} /></Field>;
  return (
    <>
      <CareHeader title="Réanimation" id={id} p={p} ward={(a.ward as unknown as { name: string }).name} sp={sp} ok={{ mesure: "Mesure enregistrée.", fiche: "Fiche quotidienne enregistrée : SOFA calculé." }} />
      {alerts.length > 0 && <div className="flex flex-col gap-2" data-alertes>{alerts.map((x, i) => <Notice key={i} tone={x.level === "danger" ? "danger" : "warn"}>{x.text}</Notice>)}</div>}
      <div className="mb-4 flex flex-wrap gap-2 text-sm" data-bilan>
        <Badge>Entrées 24 h : {balance24.intake} ml</Badge><Badge>Sorties 24 h : {balance24.out} ml</Badge>
        <Badge tone={Math.abs(balance24.net) > 1500 ? "warn" : "neutral"}>Bilan : {balance24.net > 0 ? "+" : ""}{balance24.net} ml</Badge>
        {weight ? <Badge>Poids {weight} kg</Badge> : <Badge tone="warn">Poids inconnu : diurèse non rapportée au poids</Badge>}
      </div>
      {open && can(staff, ["admin", "medecin", "infirmier"]) && (
        <Card title="Nouvelle mesure">
          <form action={addIcuObs.bind(null, id)} className="grid gap-3 sm:grid-cols-8" data-mesure>
            <Field label="Heure" className="sm:col-span-2"><Input type="datetime-local" name="at" defaultValue={local()} /></Field>
            {n("gcs_e", "Glasgow Y (1-4)")}{n("gcs_v", "V (1-5)")}{n("gcs_m", "M (1-6)")}{n("rass", "RASS (-5 à 4)")}
            {n("sys", "TA syst.")}{n("dia", "TA diast.")}{n("hr", "FC")}{n("spo2", "SpO₂ %")}{n("rr", "FR")}{n("temp", "T °C")}
            <Field label="Ventilation" className="sm:col-span-2"><Select name="vent_mode" defaultValue="">{[<option key="" value="">—</option>, ...Object.entries(VENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)]}</Select></Field>
            {n("fio2", "FiO₂ %")}{n("peep", "PEP")}{n("glycemia", "Glycémie g/l")}{n("intake_ml", "Entrées ml")}{n("output_ml", "Sorties ml")}{n("urine_ml", "Diurèse ml")}
            <Field label="Remarque" className="sm:col-span-4"><Input name="note" /></Field>
            <div className="sm:col-span-8"><Submit>Enregistrer</Submit></div>
          </form>
        </Card>
      )}
      {open && can(staff, ["admin", "medecin", "infirmier"]) && (
        <Card title="Fiche quotidienne (SOFA, prévention, ABCDEF)" className="mt-6">
          <form action={saveIcuDay.bind(null, id)} className="flex flex-col gap-4 text-sm" data-icu-day>
            <div className="grid gap-3 sm:grid-cols-8">
              <Field label="Jour" className="sm:col-span-2"><Input type="date" name="day" defaultValue={today} /></Field>
              {n("pf_ratio", "PaO₂/FiO₂")}{n("platelets", "Plaquettes (G/l)")}{n("bilirubin", "Bilirubine µmol/l")}{n("gcs", "Glasgow")}{n("creatinine", "Créatinine µmol/l")}{n("urine_ml", "Diurèse 24 h ml")}
              <Field label="Cardiovasculaire" className="sm:col-span-4"><Select name="cardio" defaultValue="0"><option value="0">PAM ≥ 70</option><option value="1">PAM &lt; 70</option><option value="2">Dopamine ≤ 5 ou dobutamine</option><option value="3">Noradrénaline ≤ 0,1 µg/kg/min</option><option value="4">Noradrénaline &gt; 0,1 µg/kg/min</option></Select></Field>
            </div>
            <fieldset className="flex flex-wrap gap-4"><legend className="mb-1 font-semibold">Ventilation et prévention des pneumopathies</legend>
              {[["ventilated", "Ventilé (intubé)"], ["hob", "Tête du lit 30–45°"], ["sat", "Fenêtre de sédation"], ["oral_care", "Soins de bouche"], ["cuff", "Pression du ballonnet"], ["pud", "Prévention de l'ulcère de stress"], ["dvt", "Prévention thrombo-embolique"]].map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name={k} />{l}</label>)}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Épreuve de ventilation spontanée"><Select name="sbt_result" defaultValue=""><option value="">—</option><option value="reussie">Réussie</option><option value="echec">Échec</option><option value="non_faite">Non faite</option></Select></Field>
              <Field label="Raison si non faite" className="sm:col-span-3"><Input name="sbt_reason" /></Field>
              <Field label="Délirium (CAM-ICU)"><Select name="cam_icu" defaultValue=""><option value="">—</option><option value="negatif">Négatif</option><option value="positif">Positif</option><option value="non_evaluable">Non évaluable (RASS ≤ −4)</option></Select></Field>
              <Field label="Mobilité (IMS 0–10)"><Input name="mobility" inputMode="numeric" /></Field>
              <Field label="Cathéter central nécessaire ?"><Select name="cvc_needed" defaultValue=""><option value="">Sans objet</option><option value="oui">Oui</option><option value="non">Non : retirer</option></Select></Field>
              <Field label="Sonde urinaire nécessaire ?"><Select name="urinary_needed" defaultValue=""><option value="">Sans objet</option><option value="oui">Oui</option><option value="non">Non : retirer</option></Select></Field>
            </div>
            <div className="flex flex-wrap gap-4">{[["pain_assessed", "Douleur évaluée"], ["family", "Famille informée"]].map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name={k} />{l}</label>)}</div>
            <Field label="Objectifs du jour"><Input name="goals" placeholder="Sevrage de la noradrénaline, épreuve de ventilation, lever au fauteuil" /></Field>
            <div><Submit>Enregistrer la fiche du jour</Submit></div>
          </form>
        </Card>
      )}
      {(days ?? []).length > 0 && (
        <Card title="Fiches quotidiennes" className="mt-6">
          <Table head={["Jour", "SOFA", "Ventilé", "Prévention PAVM", "Épreuve VS", "CAM-ICU", "Mobilité", "Objectifs"]}>
            {(days ?? []).map((d) => (
              <tr key={d.id} data-icu-row={d.day}>
                <Td>{d.day}</Td><Td><Badge tone={d.sofa >= 10 ? "danger" : d.sofa >= 6 ? "warn" : "neutral"}>{d.sofa}</Badge><div className="text-xs text-muted">R{d.sofa_resp ?? "–"} C{d.sofa_coag ?? "–"} H{d.sofa_liver ?? "–"} CV{d.cardio ?? "–"} N{d.sofa_cns ?? "–"} Re{d.sofa_renal ?? "–"}</div></Td>
                <Td>{d.ventilated ? "Oui" : "Non"}</Td>
                <Td className="text-xs">{d.ventilated ? [d.hob, d.sat, d.oral_care, d.cuff, d.pud, d.dvt].filter(Boolean).length + "/6" : "—"} {d.ventilated && <span>{yes(d.hob)}{yes(d.sat)}{yes(d.oral_care)}{yes(d.cuff)}{yes(d.pud)}{yes(d.dvt)}</span>}</Td>
                <Td className="text-xs">{d.sbt_result ?? "—"}{d.sbt_reason ? ` · ${d.sbt_reason}` : ""}</Td>
                <Td>{d.cam_icu === "positif" ? <Badge tone="danger">Délirium</Badge> : d.cam_icu ?? "—"}</Td><Td>{d.mobility ?? "—"}</Td><Td className="text-xs">{d.goals ?? ""}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <p className="mt-6 text-sm"><Link className="font-semibold text-primary" href={`/admissions/${id}/reanimation/pancarte`}>Pancarte horaire et bilan des 24 h →</Link> · <Link className="text-primary" href="/soins/reanimation/lits">Tableau de réanimation</Link></p>
      <Card title={`Feuille de surveillance (${obs.length})`} className="mt-6">
        <Table head={["Heure", "Glasgow", "RASS", "TA (PAM)", "FC", "SpO₂", "FR", "T°", "Ventilation", "Glyc.", "Entrées", "Sorties", "Diurèse", "Par"]} empty="Aucune mesure.">
          {obs.map((o) => (
            <tr key={o.id} data-obs>
              <Td>{dateTimeFr(o.observed_at)}</Td><Td className={gcs(o) !== null && gcs(o)! <= 8 ? "font-semibold text-danger" : ""}>{gcs(o) ?? "—"}</Td><Td>{o.rass ?? "—"}</Td>
              <Td className={map(o) !== null && map(o)! < 65 ? "font-semibold text-danger" : ""}>{o.sys ? `${o.sys}/${o.dia} (${map(o)})` : "—"}</Td><Td>{o.hr ?? "—"}</Td><Td>{o.spo2 ?? "—"}</Td><Td>{o.rr ?? "—"}</Td><Td>{o.temp ?? "—"}</Td>
              <Td className="text-xs">{o.vent_mode ? VENT[o.vent_mode] : "—"}{o.fio2 ? ` · FiO₂ ${o.fio2} %` : ""}{o.peep ? ` · PEP ${o.peep}` : ""}</Td><Td>{o.glycemia ?? "—"}</Td>
              <Td>{o.intake_ml ?? "—"}</Td><Td>{o.output_ml ?? "—"}</Td><Td>{o.urine_ml ?? "—"}</Td><Td className="text-xs">{o.who?.full_name ?? "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
