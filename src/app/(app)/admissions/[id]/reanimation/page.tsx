import { Badge, Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { dateTimeFr } from "@/lib/format";
import { VENT, gcs, icuAssess, map, type IcuObs } from "@/lib/icu";
import { CareHeader, careContext } from "../care-header";
import { addIcuObs } from "../care-actions";

export const metadata = { title: "Surveillance de réanimation" };
export const dynamic = "force-dynamic";
const local = () => new Date().toISOString().slice(0, 16);

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { supabase, a, p, open } = await careContext(id);
  const [{ data: rows }, { data: w }] = await Promise.all([
    supabase.from("icu_obs").select("*, who:profiles(full_name)").eq("admission_id", id).order("observed_at"),
    supabase.from("vitals").select("weight").eq("patient_id", p.id).not("weight", "is", null).order("taken_at", { ascending: false }).limit(1),
  ]);
  const obs = (rows ?? []) as (IcuObs & { id: string; note: string | null; who: { full_name: string } | null })[];
  const weight = w?.[0]?.weight ? Number(w[0].weight) : null;
  const { alerts, balance24 } = icuAssess(obs, weight);
  const n = (name: string, label: string, extra = "") => <Field label={label}><Input name={name} inputMode="decimal" className={extra} /></Field>;
  return (
    <>
      <CareHeader title="Réanimation" id={id} p={p} ward={(a.ward as unknown as { name: string }).name} sp={sp} ok={{ mesure: "Mesure enregistrée." }} />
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
