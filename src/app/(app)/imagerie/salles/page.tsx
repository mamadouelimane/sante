import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { AutoRefresh } from "@/components/auto-refresh";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, timeFr, todayISO } from "@/lib/format";
import { declareDowntime, endDowntime, reassign, track } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { arrive: "Arrivée du patient notée.", debut: "Examen commencé.", indispo: "Indisponibilité enregistrée.", remis: "Appareil remis en service.", reprogramme: "Examen reprogrammé." };
type O = { id: string; number: string; exam_name: string; modality: string; status: string; scheduled_at: string | null; performed_at: string | null; device_id: string | null; urgency: string;
  patient: { first_name: string; last_name: string } | null };
type Dt = { id: string; device_id: string; kind: string; starts_at: string; ends_at: string | null; reason: string | null };
const mins = (d: string) => Math.max(0, Math.round((Date.now() - +new Date(d)) / 60_000));
const dur = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);

/**
 * Salles d'imagerie en temps réel : pour chaque appareil, les patients attendus (retards), présents (attente), en cours et réalisés
 * aujourd'hui ; pannes et maintenances, examens planifiés pendant l'indisponibilité à reprogrammer sur un autre appareil.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "imagerie", "medecin", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const day = todayISO(), nowIso = new Date().toISOString();
  const [{ data: devs }, { data: ords }, { data: dts }] = await Promise.all([
    supabase.from("imaging_devices").select("id, name, modality, room").eq("active", true).order("name"),
    supabase.from("imaging_orders").select("id, number, exam_name, modality, status, scheduled_at, performed_at, device_id, urgency, patient:patients(first_name, last_name)")
      .in("status", ["planifiee", "realisee", "validee"]).gte("scheduled_at", `${day}T00:00:00Z`).lt("scheduled_at", `${day}T23:59:59Z`).order("scheduled_at"),
    supabase.from("imaging_downtimes").select("id, device_id, kind, starts_at, ends_at, reason").or(`ends_at.is.null,ends_at.gt.${nowIso}`).order("starts_at"),
  ]);
  const O = (ords ?? []) as unknown as O[], D = (dts ?? []) as Dt[], devices = devs ?? [];
  const { data: tr } = O.length ? await supabase.from("imaging_tracking").select("order_id, arrived_at, started_at").in("order_id", O.map((o) => o.id)) : { data: [] };
  const T = new Map((tr ?? []).map((t) => [t.order_id as string, t as { arrived_at: string | null; started_at: string | null }]));
  const downNow = (dev: string) => D.find((d) => d.device_id === dev && d.starts_at <= nowIso);
  // examens planifiés (aujourd'hui et à venir) tombant dans une indisponibilité
  const { data: future } = D.length ? await supabase.from("imaging_orders").select("id, number, exam_name, modality, status, scheduled_at, performed_at, device_id, urgency, patient:patients(first_name, last_name)")
    .eq("status", "planifiee").in("device_id", [...new Set(D.map((d) => d.device_id))]).gte("scheduled_at", D.map((d) => d.starts_at).sort()[0]) : { data: [] };
  const impacted = ((future ?? []) as unknown as O[]).filter((o) => D.some((d) => d.device_id === o.device_id && o.scheduled_at! >= d.starts_at && (!d.ends_at || o.scheduled_at! < d.ends_at)));
  const name = (id: string | null) => devices.find((d) => d.id === id)?.name ?? "—";
  const col = "rounded-lg bg-bg p-2";
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Salles d'imagerie" subtitle={`Aujourd'hui, ${dateFr(day)}`} actions={<Link className="text-sm text-primary" href="/imagerie/planning">Planning</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {impacted.length > 0 && (
        <Card title={`${impacted.length} examen(s) à reprogrammer (appareil indisponible)`} className="mb-4 border-danger">
          <ul className="divide-y divide-line text-sm" data-a-reprogrammer>{impacted.map((o) => {
            const alt = devices.filter((d) => d.modality === o.modality && d.id !== o.device_id);
            return (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-examen={o.id}>
                <span>{dateFr(o.scheduled_at!)} {timeFr(o.scheduled_at!)} · {o.exam_name} · {o.patient ? fullName(o.patient) : ""} · {name(o.device_id)}</span>
                <form action={reassign.bind(null, o.id)} className="flex flex-wrap gap-2">
                  <Select name="device_id" defaultValue={alt[0]?.id ?? o.device_id ?? ""} className="w-44">{(alt.length ? alt : devices.filter((d) => d.id === o.device_id)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
                  <Input name="at" type="datetime-local" aria-label="Nouvelle date" className="w-48" />
                  <Submit variant="secondary" className="px-2 py-1" pendingText="…">Reprogrammer</Submit>
                </form>
              </li>);
          })}</ul>
          <p className="mt-1 text-xs text-muted">Sans nouvelle date, l&apos;examen garde son heure sur l&apos;autre appareil.</p>
        </Card>)}
      <div className="grid gap-4 xl:grid-cols-2" data-salles>
        {devices.map((dv) => {
          const down = downNow(dv.id);
          const mine = O.filter((o) => o.device_id === dv.id);
          const done = mine.filter((o) => o.status !== "planifiee");
          const plan = mine.filter((o) => o.status === "planifiee");
          const started = plan.filter((o) => T.get(o.id)?.started_at), present = plan.filter((o) => T.get(o.id)?.arrived_at && !T.get(o.id)?.started_at), waiting = plan.filter((o) => !T.get(o.id)?.arrived_at);
          const line = (o: O, extra: React.ReactNode) => (
            <li key={o.id} className="py-1" data-examen={o.id}><Link className="font-medium text-primary" href={`/imagerie/${o.id}`}>{o.patient ? fullName(o.patient) : "Patient"}</Link>
              <span className="block text-xs text-muted">{o.scheduled_at ? timeFr(o.scheduled_at) : ""} · {o.exam_name}{o.urgency === "urgente" ? " · urgent" : ""}</span>{extra}</li>);
          return (
            <Card key={dv.id} title={`${dv.name}${dv.room ? ` · ${dv.room}` : ""}`} actions={down ? <Badge tone="danger">{down.kind === "panne" ? "En panne" : "En maintenance"}</Badge> : <Badge tone="ok">En service</Badge>}>
              <div data-appareil={dv.name}>
                {down && <div className="mb-2 text-sm text-danger">{down.kind === "panne" ? "Panne" : "Maintenance"} depuis {timeFr(down.starts_at)}{down.ends_at ? `, jusqu'à ${timeFr(down.ends_at)}` : ""}{down.reason ? ` · ${down.reason}` : ""}
                  {!down.ends_at && <form action={endDowntime.bind(null, down.id)} className="mt-1"><Submit variant="secondary" className="px-2 py-1" pendingText="…">Remettre en service</Submit></form>}</div>}
                <div className="grid gap-2 text-sm sm:grid-cols-4">
                  <div className={col} data-colonne="attendus"><p className="text-xs font-semibold text-muted">Attendus ({waiting.length})</p><ul>{waiting.map((o) => line(o, <>
                    {o.scheduled_at! < nowIso && <span className="block text-xs font-semibold text-danger">retard {dur(mins(o.scheduled_at!))}</span>}
                    <form action={track.bind(null, o.id, "arrived_at")}><Submit variant="ghost" className="px-1 py-0.5 text-xs" pendingText="…">Arrivé</Submit></form></>))}</ul></div>
                  <div className={col} data-colonne="presents"><p className="text-xs font-semibold text-muted">Présents ({present.length})</p><ul>{present.map((o) => line(o, <>
                    <span className={`block text-xs ${mins(T.get(o.id)!.arrived_at!) > 30 ? "font-semibold text-warn" : ""}`}>attend depuis {dur(mins(T.get(o.id)!.arrived_at!))}</span>
                    <form action={track.bind(null, o.id, "started_at")}><Submit variant="ghost" className="px-1 py-0.5 text-xs" pendingText="…">Commencer</Submit></form></>))}</ul></div>
                  <div className={col} data-colonne="en-cours"><p className="text-xs font-semibold text-muted">En cours ({started.length})</p><ul>{started.map((o) => line(o, <span className="block text-xs">depuis {dur(mins(T.get(o.id)!.started_at!))} · <Link className="text-primary" href={`/imagerie/${o.id}`}>terminer</Link></span>))}</ul></div>
                  <div className={col} data-colonne="realises"><p className="text-xs font-semibold text-muted">Réalisés ({done.length})</p><ul>{done.map((o) => line(o, null))}</ul></div>
                </div>
              </div>
            </Card>);
        })}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title="Déclarer une panne ou une maintenance">
          <form action={declareDowntime} className="grid gap-3 sm:grid-cols-2" data-form-indispo>
            <Field label="Appareil"><Select name="device_id" required defaultValue="">{[<option key="" value="" disabled>Choisir</option>, ...devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)]}</Select></Field>
            <Field label="Type"><Select name="kind" defaultValue="panne"><option value="panne">Panne</option><option value="maintenance">Maintenance programmée</option></Select></Field>
            <Field label="Début (vide = maintenant)"><Input name="starts_at" type="datetime-local" /></Field>
            <Field label="Fin prévue (vide = inconnue)"><Input name="ends_at" type="datetime-local" /></Field>
            <div className="sm:col-span-2"><Input name="reason" placeholder="Motif (facultatif)" /></div>
            <div className="sm:col-span-2"><Submit>Enregistrer</Submit></div>
          </form>
        </Card>
        <Card title="Indisponibilités en cours et à venir">
          {!D.length ? <p className="text-sm text-muted">Aucune.</p> : (
            <ul className="divide-y divide-line text-sm" data-indispos>{D.map((d) => (
              <li key={d.id} className="py-2">{name(d.device_id)} · {d.kind === "panne" ? "panne" : "maintenance"} · du {dateFr(d.starts_at)} {timeFr(d.starts_at)}{d.ends_at ? ` au ${dateFr(d.ends_at)} ${timeFr(d.ends_at)}` : " (fin inconnue)"}{d.reason ? ` · ${d.reason}` : ""}</li>))}</ul>)}
        </Card>
      </div>
    </>
  );
}
