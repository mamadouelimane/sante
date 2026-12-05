import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { MR_STATUS } from "@/lib/imaging-more";
import { MRI_RESULT } from "@/lib/imaging-safety";
import { logMagnet, saveImagingSettings } from "../more-actions";

export const metadata = { title: "Sécurité IRM" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { releve: "Relevé de l'aimant enregistré.", seuil: "Seuil d'alerte enregistré." };

/** IRM : patients en attente de décision, implants des prochains patients, relevés quotidiens de l'aimant. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "imagerie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [{ data: devices }, { data: logs }, { data: settings }, { data: upcoming }] = await Promise.all([
    supabase.from("imaging_devices").select("id, name, room").eq("modality", "irm").eq("active", true).order("name"),
    supabase.from("mri_magnet_logs").select("*, by:profiles!mri_magnet_logs_logged_by_fkey(full_name)").gte("logged_at", since).order("logged_at", { ascending: false }),
    supabase.from("imaging_settings").select("helium_alert_pct").maybeSingle(),
    supabase.from("imaging_orders").select("id, number, exam_name, status, scheduled_at, patient_id, patient:patients(first_name, last_name, file_number)").eq("modality", "irm").in("status", ["demandee", "planifiee"]).order("scheduled_at", { ascending: true, nullsFirst: false }).limit(40),
  ]);
  const ids = (upcoming ?? []).map((o) => o.id);
  const pids = [...new Set((upcoming ?? []).map((o) => o.patient_id))];
  const [{ data: scr }, { data: impl }] = await Promise.all([
    ids.length ? supabase.from("mri_screenings").select("order_id, result").in("order_id", ids) : Promise.resolve({ data: [] }),
    pids.length ? supabase.from("patient_implants").select("patient_id, label, mr_status").in("patient_id", pids).eq("active", true) : Promise.resolve({ data: [] }),
  ]);
  const seuil = settings?.helium_alert_pct != null ? Number(settings.helium_alert_pct) : null;
  const last = (d: string) => (logs ?? []).find((l) => l.device_id === d);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Sécurité IRM" subtitle="Patients à sécuriser avant l'examen et surveillance quotidienne de l'aimant"
        actions={<><LinkButton variant="secondary" href="/imagerie/protocoles">Protocoles</LinkButton><LinkButton variant="secondary" href="/imagerie">Examens</LinkButton></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Prochaines IRM : questionnaire et implants" className="mb-6">
        <Table head={["Examen", "Patient", "Rendez-vous", "Questionnaire", "Implants connus"]} empty="Aucune IRM à venir.">
          {(upcoming ?? []).map((o) => {
            const s = (scr ?? []).find((x) => x.order_id === o.id);
            const im = (impl ?? []).filter((x) => x.patient_id === o.patient_id);
            const pt = o.patient as unknown as { first_name: string; last_name: string; file_number: string };
            return (
              <tr key={o.id} data-irm-avenir={s?.result ?? "a_faire"}>
                <Td><Link className="font-semibold text-primary" href={`/imagerie/${o.id}`}>{o.number}</Link> · {o.exam_name}</Td>
                <Td>{fullName(pt)} <span className="text-xs text-muted">{pt.file_number}</span></Td>
                <Td>{o.scheduled_at ? dateTimeFr(o.scheduled_at) : <span className="text-muted">à planifier</span>}</Td>
                <Td>{s ? <Badge tone={MRI_RESULT[s.result].tone}>{MRI_RESULT[s.result].label}</Badge> : <Badge tone="warn">À remplir</Badge>}</Td>
                <Td>{im.length === 0 ? <span className="text-muted">—</span> : <span className="flex flex-wrap gap-1">{im.map((m, i) => <Badge key={i} tone={MR_STATUS[m.mr_status].tone}>{m.label}</Badge>)}</span>}</Td>
              </tr>
            );
          })}
        </Table>
      </Card>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Relevés de l'aimant (30 jours)">
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              {(devices ?? []).map((d) => { const l = last(d.id); const low = l && seuil != null && Number(l.helium_pct) < seuil; return (
                <div key={d.id} className="rounded-lg border border-line p-3 text-sm" data-aimant={d.name}>
                  <p className="font-semibold">{d.name}{d.room ? ` · ${d.room}` : ""}</p>
                  {l ? <p>Hélium <b className={low ? "text-danger" : ""}>{String(l.helium_pct).replace(".", ",")} %</b> · tête froide {l.cold_head_ok ? "en marche" : <b className="text-danger">en défaut</b>} · {dateTimeFr(l.logged_at)}</p> : <p className="text-muted">Aucun relevé.</p>}
                  {l && l.logged_at.slice(0, 10) !== today && <p className="text-xs text-warn">Pas de relevé aujourd&apos;hui.</p>}
                </div>
              ); })}
              {(devices ?? []).length === 0 && <p className="text-sm text-muted">Aucun appareil d&apos;IRM déclaré (Imagerie › Salles).</p>}
            </div>
            <Table head={["Date", "Appareil", "Hélium", "Tête froide", "Salle", "Arrêt d'urgence", "Par"]} empty="Aucun relevé.">
              {(logs ?? []).slice(0, 40).map((l) => (
                <tr key={l.id}>
                  <Td>{dateFr(l.logged_at)}</Td><Td>{(devices ?? []).find((d) => d.id === l.device_id)?.name ?? "—"}</Td>
                  <Td>{String(l.helium_pct).replace(".", ",")} %</Td><Td>{l.cold_head_ok ? "OK" : <Badge tone="danger">Défaut</Badge>}</Td>
                  <Td>{l.room_temp != null ? `${l.room_temp} °C` : "—"}{l.humidity_pct != null ? ` · ${l.humidity_pct} %` : ""}</Td>
                  <Td>{l.quench_button_checked ? "Vérifié" : "—"}</Td><Td>{(l.by as { full_name: string } | null)?.full_name ?? "—"}</Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          {(devices ?? []).length > 0 && (
            <Card title="Relevé du jour">
              <form action={logMagnet} className="flex flex-col gap-2" data-releve-form>
                <Field label="Appareil"><select name="device_id" className="rounded-lg border border-line px-3 py-2 text-sm">{(devices ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
                <Field label="Niveau d'hélium (%) *"><Input name="helium_pct" inputMode="decimal" required /></Field>
                <div className="grid grid-cols-2 gap-2"><Field label="Température (°C)"><Input name="room_temp" inputMode="decimal" /></Field><Field label="Humidité (%)"><Input name="humidity_pct" inputMode="decimal" /></Field></div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="cold_head_ok" value="1" defaultChecked />Tête froide en marche (bruit du compresseur)</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="quench" value="1" />Bouton d&apos;arrêt d&apos;urgence (quench) vérifié et accessible</label>
                <Field label="Observation"><Textarea name="note" rows={2} /></Field>
                <Submit>Enregistrer le relevé</Submit>
              </form>
              <p className="mt-2 text-xs text-muted">Une tête froide en défaut ou un hélium sous le seuil prévient aussitôt l&apos;administrateur et l&apos;équipe d&apos;imagerie.</p>
            </Card>
          )}
          <Card title="Seuil d'alerte hélium">
            <p className="text-sm">{seuil == null ? "Aucun seuil fixé : seul le défaut de tête froide déclenche une alerte." : `Alerte sous ${String(seuil).replace(".", ",")} %.`}</p>
            {can(staff, ["admin"]) && (
              <form action={saveImagingSettings.bind(null, "/imagerie/irm")} className="mt-2 flex items-end gap-2">
                <Field label="Seuil (%)" hint="Valeur recommandée par le constructeur de l'appareil."><Input name="helium_alert_pct" inputMode="decimal" className="w-24" defaultValue={seuil ?? ""} /></Field>
                <Submit variant="secondary">Enregistrer</Submit>
              </form>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
