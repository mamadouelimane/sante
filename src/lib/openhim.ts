// Raccordement OpenHIE : envoi des événements cliniques au canal FHIR d'OpenHIM (Interoperability Layer).
// Mode « simulation » : le Bundle est construit et validé, rien ne sort. Mode « api » : POST HTTPS vers
// {adresse}/fhir avec l'authentification du client OpenHIM (variable d'environnement GRAVITY_OPENHIM_AUTH = « client:motdepasse »).
import { patientResource, SYS } from "./fhir";
import { organizationResource } from "./fhir-clinical";

export const OPENHIM_AUTH_ENV = "GRAVITY_OPENHIM_AUTH";
export const MAX_ATTEMPTS = 6;
export type HieConnector = { mode: "desactive" | "simulation" | "api"; endpoint: string | null; timeout_ms: number };
export const EVENT_LABEL: Record<string, string> = { patient: "Identité du patient", consultation: "Consultation terminée", sortie: "Sortie d'hospitalisation" };
export const HIE_STATUS: Record<string, { label: string; tone: "ok" | "info" | "warn" | "danger" | "neutral" }> = {
  en_attente: { label: "En attente", tone: "info" }, envoye: { label: "Envoyé", tone: "ok" }, simule: { label: "Simulé", tone: "neutral" },
  echec: { label: "Échec, nouvel essai prévu", tone: "warn" }, abandonne: { label: "Abandonné", tone: "danger" },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
type Item = { id: string; clinic_id: string; event: string; patient_id: string; ref_id: string | null; attempts: number };

export async function getHie(db: Db, clinicId?: string): Promise<HieConnector> {
  let q = db.from("national_connectors").select("mode, endpoint, timeout_ms").eq("kind", "openhim");
  if (clinicId) q = q.eq("clinic_id", clinicId);
  const { data } = await q.maybeSingle();
  return (data as HieConnector | null) ?? { mode: "desactive", endpoint: null, timeout_ms: 8000 };
}

/** Bundle FHIR « transaction » : Patient, Organization et, selon l'événement, Encounter (+ diagnostics). */
export async function buildTransaction(db: Db, it: Item) {
  const [{ data: p }, { data: c }] = await Promise.all([
    db.from("patients").select("id, first_name, last_name, sex, birth_date, phone, address, nin, file_number, updated_at, national_id").eq("id", it.patient_id).single(),
    db.from("clinics").select("id, name, phone, address, facility_code").eq("id", it.clinic_id).single(),
  ]);
  const pat = patientResource(p) as Record<string, unknown> & { identifier: unknown[] };
  if (p.national_id) pat.identifier.push({ use: "official", system: "https://sante.gouv.sn/fhir/NamingSystem/dpp", value: p.national_id });
  const org = organizationResource(c);
  const entries: Record<string, unknown>[] = [pat, org];
  if (it.event !== "patient" && it.ref_id) {
    const isOpd = it.event === "consultation";
    const { data: e } = isOpd
      ? await db.from("opd_visits").select("id, visit_date, started_at, ended_at, reason").eq("id", it.ref_id).single()
      : await db.from("admissions").select("id, admitted_at, discharged_at, reason, status").eq("id", it.ref_id).single();
    const { data: dx } = await db.from("diagnoses").select("id, code, label, rank, created_at").eq(isOpd ? "visit_id" : "admission_id", it.ref_id).neq("status", "errone");
    const enc: Record<string, unknown> = {
      resourceType: "Encounter", id: e.id, status: "finished",
      class: { system: SYS.actCode, code: isOpd ? "AMB" : "IMP", display: isOpd ? "ambulatory" : "inpatient encounter" },
      subject: { reference: `Patient/${p.id}` }, serviceProvider: { reference: `Organization/${c.id}` },
      period: isOpd ? { start: e.started_at ?? e.visit_date, ...(e.ended_at ? { end: e.ended_at } : {}) } : { start: e.admitted_at, ...(e.discharged_at ? { end: e.discharged_at } : {}) },
      ...(e.reason ? { reasonCode: [{ text: e.reason }] } : {}),
    };
    const conds = (dx ?? []).map((d: { id: string; code: string; label: string; rank: string; created_at: string }) => ({
      resourceType: "Condition", id: d.id, subject: { reference: `Patient/${p.id}` }, encounter: { reference: `Encounter/${e.id}` },
      code: { coding: [{ system: SYS.icd10, code: d.code, display: d.label }], text: d.label }, recordedDate: d.created_at,
      category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-category", code: "encounter-diagnosis" }] }],
    }));
    enc.diagnosis = conds.map((x: { id: string }, i: number) => ({ condition: { reference: `Condition/${x.id}` }, rank: i + 1 }));
    entries.push(enc, ...conds);
  }
  return {
    resourceType: "Bundle", type: "transaction", timestamp: new Date().toISOString(),
    meta: { tag: [{ system: "https://gravity-sante.sn/fhir/evenement", code: it.event }] },
    entry: entries.map((r) => ({ fullUrl: `${r.resourceType}/${r.id}`, resource: r, request: { method: "PUT", url: `${r.resourceType}/${r.id}` } })),
  };
}

/** Traite la file : éléments dus (en attente ou en échec dont le délai est passé). Renvoie le bilan. */
export async function processOutbox(db: Db, clinicId: string | null, limit = 50) {
  let q = db.from("hie_outbox").select("id, clinic_id, event, patient_id, ref_id, attempts").in("status", ["en_attente", "echec"]).lte("next_try_at", new Date().toISOString()).order("created_at").limit(limit);
  if (clinicId) q = q.eq("clinic_id", clinicId);
  const { data: items } = await q;
  const res = { envoyes: 0, simules: 0, echecs: 0 };
  const conns = new Map<string, HieConnector>();
  for (const it of (items ?? []) as Item[]) {
    if (!conns.has(it.clinic_id)) conns.set(it.clinic_id, await getHie(db, it.clinic_id));
    const c = conns.get(it.clinic_id)!;
    if (c.mode === "desactive") continue;
    let bundle: unknown;
    try { bundle = await buildTransaction(db, it); } catch (e) {
      await db.from("hie_outbox").update({ status: "abandonne", last_error: `Données introuvables : ${(e as Error).message}`.slice(0, 500) }).eq("id", it.id);
      res.echecs++; continue;
    }
    if (c.mode === "simulation") {
      await db.from("hie_outbox").update({ status: "simule", sent_at: new Date().toISOString(), attempts: it.attempts + 1, transaction_id: `SIM-${it.id.slice(0, 8)}` }).eq("id", it.id);
      res.simules++; continue;
    }
    const auth = process.env[OPENHIM_AUTH_ENV];
    let status = 0, err: string | null = null, tx: string | null = null;
    if (!c.endpoint) err = "Adresse OpenHIM non configurée";
    else if (!auth) err = `Identifiants manquants sur le serveur (${OPENHIM_AUTH_ENV})`;
    else {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), c.timeout_ms);
      try {
        const r = await fetch(c.endpoint.replace(/\/+$/, "") + "/fhir", {
          method: "POST", signal: ctl.signal, cache: "no-store",
          headers: { "Content-Type": "application/fhir+json", Accept: "application/fhir+json", Authorization: `Basic ${Buffer.from(auth).toString("base64")}` },
          body: JSON.stringify(bundle),
        });
        status = r.status; tx = r.headers.get("x-openhim-transactionid");
        if (!r.ok) err = `HTTP ${r.status} : ${(await r.text()).slice(0, 300)}`;
      } catch (e) { err = (e as Error).name === "AbortError" ? `Pas de réponse en ${c.timeout_ms / 1000} s` : `OpenHIM injoignable : ${(e as Error).message}`; }
      finally { clearTimeout(t); }
    }
    const attempts = it.attempts + 1;
    if (!err) {
      await db.from("hie_outbox").update({ status: "envoye", sent_at: new Date().toISOString(), attempts, http_status: status, transaction_id: tx, last_error: null }).eq("id", it.id);
      res.envoyes++;
    } else {
      await db.from("hie_outbox").update({
        status: attempts >= MAX_ATTEMPTS ? "abandonne" : "echec", attempts, http_status: status || null, last_error: err.slice(0, 500),
        next_try_at: new Date(Date.now() + attempts * attempts * 5 * 60_000).toISOString(),
      }).eq("id", it.id);
      res.echecs++;
    }
  }
  return res;
}

/** Configuration du médiateur à importer dans la console OpenHIM (canal FHIR vers Gravity Santé). */
export function mediatorConfig(base: string, clinicName: string) {
  return {
    urn: "urn:mediator:gravity-sante", version: "1.0.0", name: `Gravity Santé — ${clinicName}`,
    description: "Système d'information hospitalier : publication des identités, consultations et sorties (FHIR R4) et API FHIR en lecture.",
    endpoints: [{ name: "API FHIR Gravity Santé", host: new URL(base).hostname, port: 443, path: "/api/fhir", type: "http", secured: true }],
    defaultChannelConfig: [{
      name: "Gravity Santé — FHIR", urlPattern: "^/fhir/gravity/.*$", type: "http", methods: ["GET"], authType: "private", allow: ["gravity-sante"],
      routes: [{ name: "Gravity Santé", host: new URL(base).hostname, port: 443, path: "/api/fhir", secured: true, primary: true, type: "http" }],
    }],
  };
}
