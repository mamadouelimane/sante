import { createHash } from "node:crypto";
import { SYS } from "./fhir";
import { authorization } from "./connector-auth";

// Connecteurs nationaux : vérification des droits CSU et registre national des patients (DPP).
// Trois modes : « desactive », « simulation » (réponse calculée sur place, rien ne sort de
// l'établissement) et « api » (appel HTTPS au service national ; le jeton est lu dans une
// variable d'environnement du serveur, jamais en base).

export type ConnectorKind = "csu" | "registre_patients" | "sencsu" | "dhis2" | "etat_civil";
export type Connector = { kind: ConnectorKind; mode: "desactive" | "simulation" | "api"; endpoint: string | null; timeout_ms: number };

export const CONNECTOR_LABEL: Record<ConnectorKind, string> = {
  csu: "Vérification des droits CSU (Agence de la couverture maladie universelle)",
  registre_patients: "Registre national des patients (identifiant unique du dossier patient partagé)",
  sencsu: "Transmission des bordereaux à SEN-CSU (demandes de remboursement FHIR Claim)",
  dhis2: "Envoi automatique du rapport mensuel à DHIS2 (entrepôt national EDS-SN)",
  etat_civil: "Déclarations de naissance et de décès au centre d'état civil",
};
export const CONNECTOR_TOKEN_ENV: Record<ConnectorKind, string> = { csu: "GRAVITY_CSU_TOKEN", registre_patients: "GRAVITY_DPP_TOKEN", sencsu: "GRAVITY_SENCSU_TOKEN", dhis2: "GRAVITY_DHIS2_TOKEN", etat_civil: "GRAVITY_ETATCIVIL_TOKEN" };
export const connectorPrefix = (k: ConnectorKind) => CONNECTOR_TOKEN_ENV[k].replace(/_TOKEN$/, "");
export const MODE_LABEL: Record<string, string> = { desactive: "Désactivé", simulation: "Simulation", api: "Service national (API)", manuel: "Saisie manuelle" };

export const COVERAGE_RESULT: Record<string, { label: string; tone: "ok" | "danger" | "warn" | "neutral" }> = {
  ouverts: { label: "Droits ouverts", tone: "ok" },
  fermes: { label: "Droits fermés", tone: "danger" },
  inconnu: { label: "Bénéficiaire inconnu", tone: "warn" },
  erreur: { label: "Service indisponible", tone: "neutral" },
};
export const REGISTRY_STATUS: Record<string, { label: string; tone: "ok" | "danger" | "warn" | "neutral" }> = {
  ok: { label: "Effectué", tone: "ok" },
  introuvable: { label: "Introuvable", tone: "warn" },
  plusieurs: { label: "Plusieurs candidats", tone: "warn" },
  conflit: { label: "Conflit", tone: "danger" },
  erreur: { label: "Erreur", tone: "neutral" },
};
export const REGISTRY_ACTION: Record<string, string> = { recherche: "Recherche", publication: "Création au registre", rattachement: "Rattachement", detachement: "Détachement" };

export const SYS_DPP = "https://sante.gouv.sn/fhir/NamingSystem/dpp";

export function normNin(v: string | null | undefined) {
  const s = (v ?? "").replace(/\D/g, "");
  return s.length >= 13 && s.length <= 17 ? s : null;
}

const h = (s: string) => createHash("sha256").update(s).digest();

// ---------------------------------------------------------------- CSU
export type CoverageAnswer = {
  result: "ouverts" | "fermes" | "inconnu" | "erreur";
  rate?: number | null; rights_until?: string | null; regime?: string | null; beneficiary?: string | null; reference?: string | null;
  error?: string | null; ms: number;
};
export type CoverageQuery = { nin: string | null; member_number: string | null; payer_name: string; payer_rate: number; last_name: string; first_name: string };

/** Réponse simulée, stable pour un même bénéficiaire : utile pour former les agents et tester les écrans. */
export function simulateCoverage(q: CoverageQuery): CoverageAnswer {
  const key = (q.member_number ?? "").trim() || q.nin || "";
  if (!key) return { result: "inconnu", error: "Ni numéro d'adhérent ni NIN", ms: 0 };
  const b = h(`csu:${key}`);
  const last = key.replace(/\D/g, "").slice(-1);
  if (last === "0") return { result: "fermes", regime: q.payer_name, beneficiary: `${q.first_name} ${q.last_name}`, reference: `SIM-${b.toString("hex").slice(0, 8).toUpperCase()}`, ms: 120 };
  if (b[0] < 20) return { result: "inconnu", ms: 140 };
  const y = new Date().getFullYear();
  return {
    result: "ouverts", rate: q.payer_rate, rights_until: `${y}-12-31`, regime: q.payer_name,
    beneficiary: `${q.first_name} ${q.last_name}`, reference: `SIM-${b.toString("hex").slice(0, 8).toUpperCase()}`, ms: 90 + (b[1] % 80),
  };
}

async function call(c: Connector, path: string, init: RequestInit) {
  if (!c.endpoint) throw new Error("Adresse du service non configurée");
  const auth = await authorization(connectorPrefix(c.kind), c.timeout_ms);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), c.timeout_ms);
  const started = Date.now();
  try {
    const res = await fetch(c.endpoint.replace(/\/+$/, "") + path, {
      ...init, signal: ctl.signal, cache: "no-store",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: auth, ...(init.headers ?? {}) },
    });
    const ms = Date.now() - started;
    const text = await res.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { /* réponse non JSON */ }
    return { status: res.status, body, ms };
  } catch (e) {
    throw new Error((e as Error).name === "AbortError" ? `Pas de réponse en ${c.timeout_ms / 1000} s` : `Service injoignable : ${(e as Error).message}`);
  } finally { clearTimeout(t); }
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 200) : null);
const isDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/**
 * Contrat attendu du service d'éligibilité :
 * POST {endpoint}/eligibilite  { nin, numero_adherent, nom, prenom }
 * → 200 { statut: "ouverts"|"fermes"|"inconnu", taux, fin_droits: "AAAA-MM-JJ", regime, beneficiaire, reference }
 * → 404 bénéficiaire inconnu.
 */
export async function apiCoverage(c: Connector, q: CoverageQuery): Promise<CoverageAnswer> {
  try {
    const r = await call(c, "/eligibilite", { method: "POST", body: JSON.stringify({ nin: q.nin, numero_adherent: q.member_number, nom: q.last_name, prenom: q.first_name }) });
    if (r.status === 404) return { result: "inconnu", ms: r.ms };
    if (r.status !== 200 || !r.body || typeof r.body !== "object") return { result: "erreur", error: `Réponse HTTP ${r.status}`, ms: r.ms };
    const b = r.body as Record<string, unknown>;
    const st = b.statut;
    if (st !== "ouverts" && st !== "fermes" && st !== "inconnu") return { result: "erreur", error: "Réponse illisible (statut)", ms: r.ms };
    const rate = typeof b.taux === "number" && b.taux >= 0 && b.taux <= 100 ? Math.round(b.taux) : null;
    if (st === "ouverts" && rate === null) return { result: "erreur", error: "Réponse illisible (taux)", ms: r.ms };
    return { result: st, rate, rights_until: isDate(b.fin_droits), regime: str(b.regime), beneficiary: str(b.beneficiaire), reference: str(b.reference), ms: r.ms };
  } catch (e) {
    return { result: "erreur", error: (e as Error).message, ms: 0 };
  }
}

// ---------------------------------------------------------------- registre national des patients
export type RegistryIdentity = { national_id: string; last_name: string; first_name: string; birth_date: string | null; sex: string | null };
export type RegistryAnswer = { status: "ok" | "introuvable" | "plusieurs" | "erreur"; candidates: RegistryIdentity[]; error?: string | null; ms: number };
export type LocalPatient = { id: string; first_name: string; last_name: string; sex: string | null; birth_date: string | null; phone: string | null; address: string | null; nin: string | null; file_number: string; updated_at: string };

export function simulatedNationalId(seed: string) {
  const b = h(`dpp:${seed}`).toString("hex").toUpperCase();
  return `SN-${b.slice(0, 4)}-${b.slice(4, 8)}-${b.slice(8, 12)}`;
}

/** Simulation : le registre « connaît » toute personne qui a un NIN valide, avec l'identité du dossier local. */
export function simulateSearch(p: LocalPatient): RegistryAnswer {
  const nin = normNin(p.nin);
  if (!nin) return { status: "introuvable", candidates: [], ms: 60 };
  return { status: "ok", candidates: [{ national_id: simulatedNationalId(nin), last_name: p.last_name, first_name: p.first_name, birth_date: p.birth_date, sex: p.sex }], ms: 110 };
}
export function simulatePublish(p: LocalPatient): RegistryAnswer {
  return { status: "ok", candidates: [{ national_id: simulatedNationalId(normNin(p.nin) ?? `local:${p.id}`), last_name: p.last_name, first_name: p.first_name, birth_date: p.birth_date, sex: p.sex }], ms: 150 };
}

function fromFhir(r: Record<string, unknown>): RegistryIdentity | null {
  const ids = Array.isArray(r.identifier) ? (r.identifier as Record<string, unknown>[]) : [];
  const id = ids.find((i) => i.system === SYS_DPP)?.value;
  if (typeof id !== "string") return null;
  const n = Array.isArray(r.name) ? (r.name[0] as Record<string, unknown>) : {};
  const given = Array.isArray(n?.given) ? (n.given as string[]).join(" ") : "";
  return {
    national_id: id.toUpperCase(), last_name: String(n?.family ?? ""), first_name: given,
    birth_date: isDate(r.birthDate), sex: r.gender === "female" ? "F" : r.gender === "male" ? "M" : null,
  };
}

/** GET {endpoint}/Patient?identifier=<système NIN>|<nin>  (ou nom + date de naissance), réponse : Bundle FHIR R4. */
export async function apiSearch(c: Connector, p: LocalPatient): Promise<RegistryAnswer> {
  const nin = normNin(p.nin);
  const qs = nin
    ? `identifier=${encodeURIComponent(`${SYS.nin}|${nin}`)}`
    : `family=${encodeURIComponent(p.last_name)}&given=${encodeURIComponent(p.first_name)}${p.birth_date ? `&birthdate=${p.birth_date}` : ""}`;
  try {
    const r = await call(c, `/Patient?${qs}`, { method: "GET", headers: { Accept: "application/fhir+json" } });
    if (r.status !== 200 || !r.body || (r.body as Record<string, unknown>).resourceType !== "Bundle") return { status: "erreur", candidates: [], error: `Réponse HTTP ${r.status}`, ms: r.ms };
    const entries = ((r.body as Record<string, unknown>).entry as { resource?: Record<string, unknown> }[] | undefined) ?? [];
    const cands = entries.map((e) => (e.resource ? fromFhir(e.resource) : null)).filter((x): x is RegistryIdentity => !!x).slice(0, 10);
    return { status: cands.length === 0 ? "introuvable" : cands.length === 1 ? "ok" : "plusieurs", candidates: cands, ms: r.ms };
  } catch (e) {
    return { status: "erreur", candidates: [], error: (e as Error).message, ms: 0 };
  }
}

/** POST {endpoint}/Patient (ressource FHIR) → 201 avec la ressource créée portant l'identifiant DPP. */
export async function apiPublish(c: Connector, resource: Record<string, unknown>): Promise<RegistryAnswer> {
  try {
    const r = await call(c, "/Patient", { method: "POST", body: JSON.stringify(resource), headers: { "Content-Type": "application/fhir+json" } });
    if ((r.status !== 200 && r.status !== 201) || !r.body) return { status: "erreur", candidates: [], error: `Réponse HTTP ${r.status}`, ms: r.ms };
    const id = fromFhir(r.body as Record<string, unknown>);
    return id ? { status: "ok", candidates: [id], ms: r.ms } : { status: "erreur", candidates: [], error: "Identifiant national absent de la réponse", ms: r.ms };
  } catch (e) {
    return { status: "erreur", candidates: [], error: (e as Error).message, ms: 0 };
  }
}

/** Écarts d'identité entre le dossier local et la fiche nationale (à vérifier avant rattachement). */
export function identityGaps(p: LocalPatient, n: RegistryIdentity) {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
  const gaps: string[] = [];
  if (norm(p.last_name) !== norm(n.last_name)) gaps.push(`nom : ${n.last_name}`);
  if (norm(p.first_name) !== norm(n.first_name)) gaps.push(`prénom : ${n.first_name}`);
  if (p.birth_date && n.birth_date && p.birth_date !== n.birth_date) gaps.push(`naissance : ${n.birth_date}`);
  if (p.sex && n.sex && p.sex !== n.sex) gaps.push(`sexe : ${n.sex}`);
  return gaps;
}

export async function getConnector(supabase: { from: (t: string) => any }, kind: ConnectorKind): Promise<Connector> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data } = await supabase.from("national_connectors").select("kind, mode, endpoint, timeout_ms").eq("kind", kind).maybeSingle();
  return (data as Connector | null) ?? { kind, mode: "simulation", endpoint: null, timeout_ms: 8000 };
}

// ---------------------------------------------------------------- dossier patient partagé : dépôt de documents
export type DppSendAnswer = { status: "accepte" | "rejete" | "erreur"; reference: string | null; error: string | null };

/** Simulation : le dossier partagé n'accepte que les documents d'un patient rattaché au registre national. */
export function simulateDppSend(nationalId: string | null, sha: string): DppSendAnswer {
  if (!nationalId) return { status: "rejete", reference: null, error: "Patient non rattaché au registre national : rapprochez d'abord son identité" };
  return { status: "accepte", reference: `SIM-DOC-${sha.slice(0, 10).toUpperCase()}`, error: null };
}

/** POST {endpoint}/Bundle (document IPS) → 201 avec l'identifiant du document dans le dossier partagé. */
export async function apiDppSend(c: Connector, bundle: Record<string, unknown>): Promise<DppSendAnswer> {
  try {
    const r = await call(c, "/Bundle", { method: "POST", body: JSON.stringify(bundle), headers: { "Content-Type": "application/fhir+json" } });
    if (r.status === 200 || r.status === 201) {
      const b = (r.body ?? {}) as Record<string, unknown>;
      return { status: "accepte", reference: str(b.id) ?? str((b.identifier as Record<string, unknown> | undefined)?.value), error: null };
    }
    if (r.status === 400 || r.status === 422) {
      const iss = ((r.body as Record<string, unknown> | null)?.issue as { diagnostics?: string }[] | undefined)?.[0]?.diagnostics;
      return { status: "rejete", reference: null, error: iss ? String(iss).slice(0, 300) : `Document refusé (HTTP ${r.status})` };
    }
    return { status: "erreur", reference: null, error: `Réponse HTTP ${r.status}` };
  } catch (e) {
    return { status: "erreur", reference: null, error: (e as Error).message };
  }
}

// ---------------------------------------------------------------- état civil
// Contrat : POST {adresse}/declarations { type: naissance|deces, numero, code_verification, ...données } → 201 { reference, statut: transmise|enregistree }
export type CivilAnswer = { status: "transmise" | "enregistree" | "rejetee" | "erreur"; reference: string | null; error: string | null };
export async function sendCivilDeclaration(c: Connector, d: { kind: string; number: string; verification_code: string; data: Record<string, unknown> }): Promise<CivilAnswer> {
  if (c.mode === "simulation") {
    const missing = d.kind === "naissance" ? ["enfant_nom", "sexe", "ne_le", "mere_nom"].filter((k) => !d.data[k]) : ["defunt_nom", "decede_le"].filter((k) => !d.data[k]);
    if (missing.length) return { status: "rejetee", reference: null, error: `Champs manquants : ${missing.join(", ")}` };
    return { status: "transmise", reference: `SIM-EC-${h(d.number + d.verification_code).toString("hex").slice(0, 8).toUpperCase()}`, error: null };
  }
  try {
    const r = await call(c, "/declarations", { method: "POST", body: JSON.stringify({ type: d.kind, numero: d.number, code_verification: d.verification_code, ...d.data }) });
    const b = (r.body ?? {}) as Record<string, unknown>;
    if (r.status === 422 || r.status === 400) return { status: "rejetee", reference: null, error: str(b.message) ?? `Rejet (HTTP ${r.status})` };
    if (r.status !== 200 && r.status !== 201) return { status: "erreur", reference: null, error: `Réponse HTTP ${r.status}` };
    return { status: b.statut === "enregistree" ? "enregistree" : "transmise", reference: str(b.reference), error: null };
  } catch (e) { return { status: "erreur", reference: null, error: (e as Error).message }; }
}
