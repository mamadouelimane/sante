import type { SupabaseClient } from "@supabase/supabase-js";
import { riskWorklist } from "./risk-worklist";

// Centre de commande : une seule vue des lits, des urgences, des sorties, des transferts, du bloc et des équipes de garde.
export type Alert = { level: "danger" | "warn"; text: string; href: string };
const MIN = 60e3;

export async function commandSnapshot(db: SupabaseClient) {
  const now = new Date(), today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + 864e5).toISOString().slice(0, 10);
  const [{ data: set }, { data: wards }, { data: beds }, { data: reqs }, { data: er }, { data: adms }, { count: inToday }, { count: outToday }, { data: calls }, { data: ops }, duty, risks] = await Promise.all([
    db.from("command_settings").select("occupancy_alert, er_wait_alert_min, bed_request_alert_min").maybeSingle(),
    db.from("wards").select("id, name, kind").eq("active", true).order("name"),
    db.from("beds").select("ward_id, status"),
    db.from("bed_requests").select("id, priority, origin, requested_at, ward_id, patient:patients(first_name, last_name)").eq("status", "en_attente").order("requested_at"),
    db.from("er_visits").select("id, arrived_at, triage, status, orientation, admission_id").neq("status", "sorti"),
    db.from("admissions").select("id, ward_id, expected_discharge").eq("status", "en_cours"),
    db.from("admissions").select("id", { count: "exact", head: true }).gte("admitted_at", today),
    db.from("admissions").select("id", { count: "exact", head: true }).gte("discharged_at", today),
    db.from("emergency_calls").select("id, number, priority, status, complaint").in("status", ["engage", "sur_place", "transport"]),
    db.from("surgeries").select("id, status, urgency, scheduled_at").gte("scheduled_at", today).lt("scheduled_at", tomorrow).neq("status", "annulee"),
    db.rpc("on_duty", { p_from: now.toISOString(), p_to: new Date(now.getTime() + 60e3).toISOString() }),
    riskWorklist(db),
  ]);
  const s = { occupancy_alert: 90, er_wait_alert_min: 60, bed_request_alert_min: 120, ...(set ?? {}) };
  const wardRows = (wards ?? []).map((w) => {
    const b = (beds ?? []).filter((x) => x.ward_id === w.id);
    const occ = b.filter((x) => x.status === "occupe").length, free = b.filter((x) => x.status === "libre").length, cleaning = b.filter((x) => x.status === "nettoyage").length;
    const usable = b.filter((x) => x.status !== "bloque").length;
    const wa = (adms ?? []).filter((a) => a.ward_id === w.id);
    return { id: w.id, name: w.name, total: b.length, occ, free, cleaning, rate: usable ? Math.round((100 * occ) / usable) : 0,
      outToday: wa.filter((a) => a.expected_discharge && a.expected_discharge <= today).length, waiting: (reqs ?? []).filter((r) => r.ward_id === w.id).length };
  }).filter((w) => w.total > 0);
  const totalUsable = (beds ?? []).filter((b) => b.status !== "bloque").length;
  const occTotal = (beds ?? []).filter((b) => b.status === "occupe").length;
  const erWaiting = (er ?? []).filter((v) => v.status === "attente");
  const erLongest = erWaiting.reduce((m, v) => Math.max(m, (now.getTime() - new Date(v.arrived_at).getTime()) / MIN), 0);
  const erBoarding = (er ?? []).filter((v) => v.orientation === "hospitalisation" && !v.admission_id).length;
  const dueToday = (adms ?? []).filter((a) => a.expected_discharge === today).length;
  const overdue = (adms ?? []).filter((a) => a.expected_discharge && a.expected_discharge < today).length;
  const dueTomorrow = (adms ?? []).filter((a) => a.expected_discharge === tomorrow).length;
  const reqWait = (reqs ?? []).map((r) => ({ ...r, min: Math.round((now.getTime() - new Date(r.requested_at).getTime()) / MIN) }));
  const urgentRisk = risks.filter((r) => r.flags.some((f) => f.level >= 3)).length;
  const alerts: Alert[] = [];
  for (const w of wardRows) if (w.rate >= s.occupancy_alert) alerts.push({ level: w.rate >= 100 ? "danger" : "warn", text: `${w.name} : ${w.rate} % des lits occupés (${w.free} libre${w.free > 1 ? "s" : ""})`, href: "/lits" });
  if (erLongest >= s.er_wait_alert_min) alerts.push({ level: erLongest >= 2 * s.er_wait_alert_min ? "danger" : "warn", text: `Urgences : un patient attend depuis ${Math.round(erLongest)} min`, href: "/urgences" });
  if (erBoarding) alerts.push({ level: "warn", text: `${erBoarding} patient(s) des urgences attendent un lit d'hospitalisation`, href: "/lits" });
  for (const r of reqWait.filter((r) => r.min >= s.bed_request_alert_min)) alerts.push({ level: r.priority === "urgente" ? "danger" : "warn", text: `Demande de lit ${r.priority === "urgente" ? "urgente " : ""}en attente depuis ${Math.floor(r.min / 60)} h ${r.min % 60} min`, href: "/lits" });
  if (urgentRisk) alerts.push({ level: "danger", text: `${urgentRisk} patient(s) hospitalisé(s) avec un NEWS2 élevé non pris en charge`, href: "/soins/a-risque" });
  if (overdue) alerts.push({ level: "warn", text: `${overdue} sortie(s) prévue(s) dépassée(s) : lits à libérer`, href: "/soins/a-risque" });
  if ((calls ?? []).some((c) => c.status === "transport")) alerts.push({ level: "warn", text: `${(calls ?? []).filter((c) => c.status === "transport").length} ambulance(s) en route vers l'hôpital`, href: "/samu" });
  // capacité prévue à 24 h : lits libres + sorties attendues − demandes en attente − patients des urgences à hospitaliser
  const free = wardRows.reduce((t, w) => t + w.free, 0);
  const projected = free + dueToday + overdue - (reqs ?? []).length - erBoarding;
  return {
    settings: s, wards: wardRows, beds: { usable: totalUsable, occ: occTotal, free, rate: totalUsable ? Math.round((100 * occTotal) / totalUsable) : 0, projected },
    er: { present: (er ?? []).length, waiting: erWaiting.length, longest: Math.round(erLongest), boarding: erBoarding, critical: (er ?? []).filter((v) => (v.triage ?? 9) <= 2).length },
    flow: { inToday: inToday ?? 0, outToday: outToday ?? 0, dueToday, dueTomorrow, overdue }, requests: reqWait, calls: calls ?? [],
    bloc: { total: (ops ?? []).length, done: (ops ?? []).filter((o) => o.status === "terminee").length, running: (ops ?? []).filter((o) => o.status === "en_cours").length, urgent: (ops ?? []).filter((o) => o.urgency && o.urgency !== "programmee").length },
    duty: ((duty.data ?? []) as unknown[]).length, risks: { patients: risks.length, urgent: urgentRisk },
    alerts: alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "danger" ? -1 : 1)),
  };
}
