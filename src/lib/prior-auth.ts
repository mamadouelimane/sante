import type { Connector } from "./national";

// Accord préalable : demande adressée à l'organisme payeur avant un acte coûteux.
// Mode « simulation » : règles plausibles d'un organisme. Mode « api » : FHIR Claim (use = preauthorization) envoyé au service SEN-CSU,
// réponse ClaimResponse (outcome, disposition, preAuthRef, montant accordé).
export type PaQuery = { member_number: string | null; rights_until: string | null; amount: number; rate: number; threshold: number | null; description: string; icd: string | null; nin: string | null };
export type PaAnswer = { status: "accordee" | "refusee" | "en_etude" | "envoyee"; reference: string | null; approved: number | null; valid_until: string | null; reason: string | null };

const in30 = () => new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);

export function simulatePriorAuth(q: PaQuery): PaAnswer {
  const ref = `SIM-AP-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  if (!q.member_number) return { status: "refusee", reference: ref, approved: null, valid_until: null, reason: "Numéro d'adhérent absent" };
  if (q.rights_until && q.rights_until < new Date().toISOString().slice(0, 10)) return { status: "refusee", reference: ref, approved: null, valid_until: null, reason: "Droits fermés" };
  if (q.threshold && q.amount > q.threshold * 5) return { status: "en_etude", reference: ref, approved: null, valid_until: null, reason: "Transmis au médecin-conseil (montant élevé)" };
  return { status: "accordee", reference: ref, approved: Math.round((q.amount * q.rate) / 100), valid_until: in30(), reason: null };
}

export async function apiPriorAuth(c: Connector, q: PaQuery, facility: string | null): Promise<PaAnswer> {
  const token = process.env.GRAVITY_SENCSU_TOKEN;
  if (!token || !c.endpoint) return { status: "envoyee", reference: null, approved: null, valid_until: null, reason: !token ? "Jeton GRAVITY_SENCSU_TOKEN absent : demande à transmettre manuellement" : "Adresse du service absente" };
  const claim = {
    resourceType: "Claim", status: "active", use: "preauthorization", created: new Date().toISOString(),
    type: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/claim-type", code: "institutional" }] },
    patient: { identifier: q.nin ? { system: "https://sante.gouv.sn/fhir/NamingSystem/nin", value: q.nin } : undefined },
    provider: { identifier: { value: facility ?? "" } }, priority: { coding: [{ code: "normal" }] },
    insurance: [{ sequence: 1, focal: true, identifier: { value: q.member_number }, coverage: { display: "SEN-CSU" } }],
    diagnosis: q.icd ? [{ sequence: 1, diagnosisCodeableConcept: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: q.icd }] } }] : undefined,
    item: [{ sequence: 1, productOrService: { text: q.description }, net: { value: q.amount, currency: "XOF" } }],
    total: { value: q.amount, currency: "XOF" },
  };
  try {
    const r = await fetch(`${c.endpoint.replace(/\/$/, "")}/Claim/$submit`, { method: "POST", signal: AbortSignal.timeout(c.timeout_ms),
      headers: { "Content-Type": "application/fhir+json", Authorization: `Bearer ${token}` }, body: JSON.stringify(claim) });
    const b = await r.json().catch(() => ({})) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!r.ok) return { status: "envoyee", reference: null, approved: null, valid_until: null, reason: `Réponse HTTP ${r.status} : à suivre manuellement` };
    const approved = b.item?.[0]?.adjudication?.find((x: any) => x.category?.coding?.[0]?.code === "benefit")?.amount?.value ?? null; // eslint-disable-line @typescript-eslint/no-explicit-any
    const st = b.outcome === "queued" || b.outcome === "partial" ? "en_etude" : b.disposition && /refus|deni/i.test(b.disposition) ? "refusee" : approved ? "accordee" : "en_etude";
    return { status: st, reference: b.preAuthRef ?? b.id ?? null, approved, valid_until: b.preAuthPeriod?.end?.slice(0, 10) ?? (st === "accordee" ? in30() : null), reason: b.disposition ?? null };
  } catch (e) {
    return { status: "envoyee", reference: null, approved: null, valid_until: null, reason: `Service injoignable (${(e as Error).message}) : à suivre manuellement` };
  }
}
