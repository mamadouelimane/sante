import Link from "next/link";
import { Badge, Card, LinkButton, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, timeFr } from "@/lib/format";
import { FRONT } from "@/lib/types";
import { markNoShows, remind } from "./actions";

export const dynamic = "force-dynamic";
const OK: Record<string, string> = { pointes: "Rendez-vous non pointés notés absents.", relance: "Relance SMS mise en file d'envoi." };
type Ap = { id: string; patient_id: string; doctor_id: string; start_at: string; end_at: string; status: string; created_at: string;
  patient: { first_name: string; last_name: string; phone: string | null; file_number: string } | null; doctor: { full_name: string } | null };

/**
 * Rendez-vous non honorés (30 derniers jours) : rendez-vous non pointés à clôturer, taux d'absence par médecin,
 * patients absents sans nouveau rendez-vous (relance SMS, nouveau rendez-vous), absences répétées signalées.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole([...FRONT, "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString(), now = Date.now();
  const { data } = await supabase.from("appointments").select("id, patient_id, doctor_id, start_at, end_at, status, created_at, patient:patients(first_name, last_name, phone, file_number), doctor:profiles(full_name)")
    .gte("start_at", since).order("start_at", { ascending: false });
  const all = (data ?? []) as unknown as Ap[];
  const past = all.filter((a) => +new Date(a.end_at) < now);
  const pending = past.filter((a) => a.status === "prevu" && +new Date(a.end_at) < now - 2 * 3600_000);
  const absents = all.filter((a) => a.status === "absent");
  const honoured = past.filter((a) => a.status === "vu" || a.status === "arrive");
  const rate = absents.length + honoured.length ? Math.round((100 * absents.length) / (absents.length + honoured.length)) : null;
  // nombre d'absences par patient sur 12 mois
  const pids = [...new Set(absents.map((a) => a.patient_id))];
  const { data: hist } = pids.length ? await supabase.from("appointments").select("patient_id, status, start_at, created_at").in("patient_id", pids).gte("start_at", new Date(now - 365 * 86_400_000).toISOString()) : { data: [] };
  const H = (hist ?? []) as { patient_id: string; status: string; start_at: string; created_at: string }[];
  const count = (p: string) => H.filter((h) => h.patient_id === p && h.status === "absent").length;
  // déjà reprogrammé : un rendez-vous prévu ou honoré, pris après le rendez-vous manqué
  const rebooked = (a: Ap) => H.some((h) => h.patient_id === a.patient_id && h.status !== "absent" && h.status !== "annule" && h.created_at > a.start_at);
  const toFollow = absents.filter((a) => !rebooked(a));
  const { data: sent } = toFollow.length ? await supabase.from("outbound_messages").select("dedupe_key").in("dedupe_key", toFollow.map((a) => `relance:${a.id}`)) : { data: [] };
  const relanced = new Set((sent ?? []).map((s) => s.dedupe_key as string));
  const byDoc = new Map<string, { name: string; abs: number; seen: number }>();
  for (const a of [...absents, ...honoured]) { const x = byDoc.get(a.doctor_id) ?? { name: a.doctor?.full_name ?? "Médecin", abs: 0, seen: 0 }; if (a.status === "absent") x.abs++; else x.seen++; byDoc.set(a.doctor_id, x); }
  return (
    <>
      <PageHeader title="Rendez-vous non honorés" subtitle="30 derniers jours" actions={<LinkButton variant="secondary" href="/rendez-vous/planning">Planning des vacations</LinkButton>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3" data-kpi>
        <Stat label="Taux d'absence" value={rate === null ? "—" : `${rate} %`} />
        <Stat label="Rendez-vous manqués" value={String(absents.length)} />
        <Stat label="Sans nouveau rendez-vous" value={String(toFollow.length)} />
      </div>
      {pending.length > 0 && (
        <Notice tone="warn"><span data-non-pointes>{pending.length} rendez-vous passés n&apos;ont pas été pointés (ni arrivé, ni absent).</span>
          <form action={markNoShows} className="mt-2"><Submit variant="secondary" className="px-2 py-1">Les noter absents</Submit></form></Notice>)}
      <Card title="Patients à recontacter" className="mt-4">
        {!toFollow.length ? <p className="text-sm text-muted">Tous les patients absents ont un nouveau rendez-vous.</p> : (
          <ul className="divide-y divide-line text-sm" data-a-recontacter>{toFollow.map((a) => {
            const n = count(a.patient_id);
            return (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-rdv={a.id}>
                <span>{a.patient ? fullName(a.patient) : "Patient"} · {a.patient?.file_number} · manqué le {dateFr(a.start_at)} à {timeFr(a.start_at)} ({a.doctor?.full_name})
                  {n >= 2 && <span className="ml-2"><Badge tone="danger">{n} absences en 12 mois</Badge></span>}{!a.patient?.phone && <span className="ml-2"><Badge tone="warn">sans téléphone</Badge></span>}</span>
                <span className="flex items-center gap-2">
                  {relanced.has(`relance:${a.id}`) ? <Badge tone="ok">relancé</Badge>
                    : a.patient?.phone && <form action={remind.bind(null, a.id)}><Submit variant="secondary" className="px-2 py-1" pendingText="…">Relancer par SMS</Submit></form>}
                  <Link className="text-primary" href={`/rendez-vous?nouveau=1&patient=${a.patient_id}`}>Nouveau rendez-vous</Link>
                  <Link className="text-primary" href={`/suivi-communautaire?${new URLSearchParams({ source: "rendez_vous", relancer: `rendez_vous:${a.id}` })}`}>Suivre la relance</Link>
                </span>
              </li>);
          })}</ul>)}
      </Card>
      <Card title="Par médecin" className="mt-4">
        <ul className="grid gap-1 text-sm sm:grid-cols-2" data-par-medecin>{[...byDoc.values()].sort((x, y) => y.abs / (y.abs + y.seen) - x.abs / (x.abs + x.seen)).map((d) => (
          <li key={d.name}>{d.name} : {d.abs} absence(s) sur {d.abs + d.seen} rendez-vous ({Math.round((100 * d.abs) / (d.abs + d.seen))} %)</li>))}</ul>
      </Card>
    </>
  );
}
