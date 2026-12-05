import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { AMNIOTIC, PLACENTA, PRESENTATION, SCAN_FLAG, SCAN_KIND, sa } from "@/lib/echo-blood-eye";
import { PregnancyNav } from "../../preg-nav";
import { addObstetricScan, applyScanEdd } from "../../echo-actions";

export const metadata = { title: "Échographies obstétricales" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { echo: "Échographie enregistrée.", terme: "Terme échographique retenu : la date prévue d'accouchement est recalculée." };
const local = (d = new Date()) => new Date(+d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const mm = (v: number | null) => (v == null ? "—" : `${String(v).replace(".", ",")} mm`);

/** Échographies d'une grossesse : datation par la LCC, biométrie, poids fœtal estimé, points d'attention. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params; const sp = await searchParams;
  const staff = await requireRole(["admin", "medecin", "infirmier", "imagerie", "direction"]);
  const write = can(staff, ["admin", "medecin", "infirmier", "imagerie"]);
  const doctor = can(staff, ["admin", "medecin"]);
  const supabase = await createClient();
  const { data: g } = await supabase.from("pregnancies").select("id, status, lmp, edd, patient_id, patient:patients(first_name, last_name, file_number)").eq("id", id).maybeSingle();
  if (!g) notFound();
  const p = g.patient as unknown as { first_name: string; last_name: string; file_number: string };
  const { data: scans } = await supabase.from("obstetric_scans").select("*, by:profiles!obstetric_scans_performed_by_fkey(full_name)").eq("pregnancy_id", id).order("scanned_at", { ascending: false });
  const gaToday = g.edd ? 280 - Math.round((+new Date(g.edd) - +new Date(new Date().toISOString().slice(0, 10))) / 864e5) : null;
  const sel = "rounded-lg border border-line px-3 py-2 text-sm";
  return (
    <>
      <PageHeader title={`Échographies — ${fullName(p)}`} subtitle={`${p.file_number} · DPA ${g.edd ? dateFr(g.edd) : "non fixée"}${gaToday != null && gaToday >= 0 && gaToday < 310 ? ` · ${sa(gaToday)} aujourd'hui` : ""}`}
        actions={<LinkButton variant="secondary" href="/maternite/echographies">Toutes les échographies</LinkButton>} />
      <PregnancyNav id={id} current="echographies" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {(scans ?? []).length === 0 && <Card><p className="text-sm text-muted">Aucune échographie enregistrée pour cette grossesse.</p></Card>}
          {(scans ?? []).map((s) => (
            <Card key={s.id} title={`${SCAN_KIND[s.kind]} · ${dateTimeFr(s.scanned_at)}`}>
              <div className="flex flex-col gap-2 text-sm" data-echo={s.kind}>
                {s.flags.length > 0 && <div className="flex flex-wrap gap-1" data-echo-flags={s.flags.join(",")}>{(s.flags as string[]).map((f) => <Badge key={f} tone={SCAN_FLAG[f]?.tone ?? "warn"}>{SCAN_FLAG[f]?.label ?? f}</Badge>)}</div>}
                <div className="grid gap-x-6 gap-y-1 sm:grid-cols-3">
                  <p>Terme (DPA) : <b>{sa(s.ga_days_lmp)}</b></p>
                  <p>Terme échographique : <b data-terme-echo>{sa(s.ga_days_scan)}</b></p>
                  {s.efw_g != null && <p>Poids estimé : <b data-pfe>{s.efw_g} g</b></p>}
                  <p>Fœtus : {s.fetuses} · activité cardiaque {s.cardiac_activity == null ? "—" : s.cardiac_activity ? "présente" : <b className="text-danger">absente</b>}{s.fhr ? ` (${s.fhr}/min)` : ""}</p>
                  {s.crl_mm != null && <p>LCC : {mm(s.crl_mm)}</p>}
                  {s.bpd_mm != null && <p>BIP {mm(s.bpd_mm)} · PC {mm(s.hc_mm)}</p>}
                  {s.ac_mm != null && <p>PA {mm(s.ac_mm)} · LF {mm(s.fl_mm)}</p>}
                  {s.presentation && <p>Présentation : {PRESENTATION[s.presentation]}</p>}
                  {s.placenta && <p>Placenta : {PLACENTA[s.placenta]}</p>}
                  {s.amniotic && <p>Liquide : {AMNIOTIC[s.amniotic]}</p>}
                  {s.cervix_mm != null && <p>Col : {mm(s.cervix_mm)}</p>}
                </div>
                {s.anomalies && <p className="text-danger">Anomalies : {s.anomalies}</p>}
                {s.conclusion && <p><b>Conclusion :</b> {s.conclusion}</p>}
                <p className="text-xs text-muted">{(s.by as { full_name: string } | null)?.full_name ?? "—"}</p>
                {s.kind === "datation" && s.ga_days_scan != null && (s.edd_applied ? <p className="text-xs text-ok">Terme échographique retenu pour la grossesse.</p> : doctor && g.status === "en_cours" && (
                  <form action={applyScanEdd.bind(null, id, s.id)}><Submit variant="secondary">Retenir ce terme (DPA recalculée)</Submit></form>
                ))}
              </div>
            </Card>
          ))}
          <p className="text-xs text-muted">Terme estimé par la longueur cranio-caudale (Robinson) au 1er trimestre, puis par la biométrie composite ; poids fœtal estimé selon Hadlock. Estimations indicatives : l&apos;interprétation reste celle de l&apos;échographiste.</p>
        </div>
        {write && g.status === "en_cours" && (
          <Card title="Nouvelle échographie">
            <form action={addObstetricScan.bind(null, id)} className="flex flex-col gap-2" data-echo-form>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Type"><Select name="kind">{Object.entries(SCAN_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Date et heure"><Input type="datetime-local" name="scanned_at" defaultValue={local()} /></Field>
                <Field label="Nombre de fœtus"><Input name="fetuses" type="number" min={1} max={4} defaultValue={1} /></Field>
                <Field label="Activité cardiaque"><select name="cardiac_activity" className={sel} defaultValue="1"><option value="1">Présente</option><option value="0">Absente</option><option value="">Non évaluée</option></select></Field>
                <Field label="Rythme cardiaque (/min)"><Input name="fhr" inputMode="numeric" /></Field>
                <Field label="LCC (mm)" hint="Datation"><Input name="crl_mm" inputMode="decimal" /></Field>
                <Field label="BIP (mm)"><Input name="bpd_mm" inputMode="decimal" /></Field>
                <Field label="PC (mm)"><Input name="hc_mm" inputMode="decimal" /></Field>
                <Field label="PA (mm)"><Input name="ac_mm" inputMode="decimal" /></Field>
                <Field label="LF (mm)"><Input name="fl_mm" inputMode="decimal" /></Field>
                <Field label="Présentation"><select name="presentation" className={sel}><option value="">—</option>{Object.entries(PRESENTATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <Field label="Placenta"><select name="placenta" className={sel}><option value="">—</option>{Object.entries(PLACENTA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <Field label="Liquide amniotique"><select name="amniotic" className={sel}><option value="">—</option>{Object.entries(AMNIOTIC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
                <Field label="Longueur du col (mm)"><Input name="cervix_mm" inputMode="decimal" /></Field>
              </div>
              <Field label="Anomalies constatées"><Textarea name="anomalies" rows={2} /></Field>
              <Field label="Conclusion"><Textarea name="conclusion" rows={2} /></Field>
              <Submit>Enregistrer l&apos;échographie</Submit>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
