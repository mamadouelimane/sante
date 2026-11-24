// Envoi des bordereaux à SEN-CSU. Simulation : contrôles faits sur place (numéro d'adhérent, droits à la date des soins).
// API : POST {adresse}/Claim/$submit (Bundle FHIR), jeton GRAVITY_SENCSU_TOKEN ; réponse attendue :
//   { "reference": "…", "rejets": [{ "facture": "<id de la ressource Claim>", "motif": "…" }] }
import { createHash } from "node:crypto";
import type { Connector } from "./national";

export const SENCSU_TOKEN_ENV = "GRAVITY_SENCSU_TOKEN";
type Inv = { id: string; number: number; issued_at: string; patient: { member_number: string | null; rights_until: string | null } | null };
export type Submission = { status: "accuse" | "rejet_partiel" | "rejete" | "erreur"; reference: string | null; details: { invoice: string; number: number; reason: string }[]; http: number | null; error: string | null; sha: string };

export async function submitBatch(c: Connector, bundle: object, invoices: Inv[]): Promise<Submission> {
  const body = JSON.stringify(bundle);
  const sha = createHash("sha256").update(body).digest("hex");
  const finish = (reference: string | null, details: Submission["details"], http: number | null): Submission => ({
    status: details.length === 0 ? "accuse" : details.length >= invoices.length ? "rejete" : "rejet_partiel", reference, details, http, error: null, sha,
  });
  if (c.mode === "simulation") {
    const details = invoices.flatMap((i) => {
      if (!i.patient?.member_number?.trim()) return [{ invoice: i.id, number: i.number, reason: "Numéro d'adhérent absent" }];
      if (i.patient.rights_until && i.patient.rights_until < i.issued_at.slice(0, 10)) return [{ invoice: i.id, number: i.number, reason: "Droits fermés à la date des soins" }];
      return [];
    });
    return finish(`SIM-${sha.slice(0, 10).toUpperCase()}`, details, null);
  }
  const token = process.env[SENCSU_TOKEN_ENV];
  if (!c.endpoint) return { status: "erreur", reference: null, details: [], http: null, error: "Adresse du service SEN-CSU non renseignée", sha };
  if (!token) return { status: "erreur", reference: null, details: [], http: null, error: `Jeton ${SENCSU_TOKEN_ENV} absent des variables d'environnement`, sha };
  try {
    const r = await fetch(`${c.endpoint.replace(/\/$/, "")}/Claim/$submit`, {
      method: "POST", signal: AbortSignal.timeout(c.timeout_ms),
      headers: { "Content-Type": "application/fhir+json", Accept: "application/json", Authorization: `Bearer ${token}` }, body,
    });
    const j = await r.json().catch(() => null) as { reference?: string; rejets?: { facture: string; motif: string }[]; message?: string } | null;
    if (!r.ok) return { status: "erreur", reference: null, details: [], http: r.status, error: j?.message ?? `HTTP ${r.status}`, sha };
    const byId = new Map(invoices.map((i) => [i.id, i]));
    const details = (j?.rejets ?? []).filter((x) => byId.has(x.facture)).map((x) => ({ invoice: x.facture, number: byId.get(x.facture)!.number, reason: String(x.motif ?? "Rejet").slice(0, 300) }));
    return finish(j?.reference ?? null, details, r.status);
  } catch (e) {
    return { status: "erreur", reference: null, details: [], http: null, error: e instanceof Error ? (e.name === "TimeoutError" ? "Délai dépassé" : e.message) : "erreur", sha };
  }
}
