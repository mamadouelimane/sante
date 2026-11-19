import { SYS, patientResource } from "./fhir";
import { VACCINES } from "./vaccines";
import { SYS_SNOMED, snomedForIcd } from "./terminology";

// Ressources FHIR R4 cliniques, partagées par l'API (clé d'établissement) et l'export depuis le dossier
// (session du soignant, droits RLS). `db` est un client Supabase déjà restreint à l'établissement.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = { from: (t: string) => any };
type Ref = { reference: string };

export const OBS_CAT = "http://terminology.hl7.org/CodeSystem/observation-category";
export const SYS_ORDER = "https://sante.gouv.sn/fhir/NamingSystem/ordre";

export async function labObservations(db: Db, pid: string, ref: Ref) {
  const { data: labs } = await db.from("lab_orders").select("id, res:lab_results!inner(results, validated_at), items:lab_order_items(id, test_name, parameters, test:lab_tests(parameters))")
    .eq("patient_id", pid).eq("status", "validee").order("created_at", { ascending: false }).limit(50);
  type LP = { name: string; unit?: string; min?: number | null; max?: number | null; loinc?: string | null };
  type LO = { id: string; res: { results: Record<string, Record<string, string>>; validated_at: string | null } | null; items: { id: string; test_name: string; parameters: LP[]; test: { parameters: LP[] } | null }[] };
  return ((labs ?? []) as LO[]).flatMap((o) => o.items.flatMap((it) => {
    const params: LP[] = Array.isArray(it.parameters) && it.parameters.length ? it.parameters : [{ name: "Résultat" }];
    return params.flatMap((pp) => {
      const raw = o.res?.results?.[it.id]?.[pp.name];
      if (raw === undefined || raw === null || String(raw).trim() === "") return [];
      const code = pp.loinc ?? (it.test?.parameters ?? []).find((x) => x.name === pp.name)?.loinc ?? null;
      const n = parseFloat(String(raw).replace(",", "."));
      const numeric = /^[<>]?\s*-?\d+([.,]\d+)?$/.test(String(raw).trim()) && Number.isFinite(n);
      return [{
        resourceType: "Observation", id: `lab-${it.id}-${encodeURIComponent(pp.name).replace(/%/g, "").slice(0, 40)}`, status: "final",
        category: [{ coding: [{ system: OBS_CAT, code: "laboratory" }] }],
        code: { ...(code ? { coding: [{ system: SYS.loinc, code, display: pp.name }] } : {}), text: `${it.test_name} — ${pp.name}` },
        subject: ref, ...(o.res?.validated_at ? { effectiveDateTime: o.res.validated_at, issued: o.res.validated_at } : {}),
        ...(numeric ? { valueQuantity: { value: n, ...(pp.unit ? { unit: pp.unit } : {}) } } : { valueString: String(raw) }),
        ...((pp.min ?? null) !== null || (pp.max ?? null) !== null ? { referenceRange: [{ ...(pp.min != null ? { low: { value: pp.min, ...(pp.unit ? { unit: pp.unit } : {}) } } : {}), ...(pp.max != null ? { high: { value: pp.max, ...(pp.unit ? { unit: pp.unit } : {}) } } : {}) }] } : {}),
      }];
    });
  }));
}

export async function conditions(db: Db, pid: string, ref: Ref) {
  const { data } = await db.from("diagnoses").select("id, clinic_id, code, label, certainty, chronic, status, onset_date, resolved_at, created_at").eq("patient_id", pid).neq("status", "errone").order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as { id: string; clinic_id: string; code: string | null; label: string; certainty: string | null; chronic: boolean; status: string; onset_date: string | null; resolved_at: string | null; created_at: string }[];
  // correspondances SNOMED rejetées par l'établissement : non transmises
  const rejected = new Set<string>();
  if (rows.length) {
    const { data: rv } = await db.from("terminology_reviews").select("source_code").eq("clinic_id", rows[0].clinic_id).eq("system", "snomed").eq("status", "rejete");
    for (const r of (rv ?? []) as { source_code: string }[]) rejected.add(r.source_code);
  }
  const sct = (code: string | null) => {
    const m = snomedForIcd(code);
    return m && !rejected.has(m.icd) ? [{ system: SYS_SNOMED, code: m.sct, display: m.display }] : [];
  };
  return rows.map((d) => ({
    resourceType: "Condition", id: d.id,
    clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: d.status === "resolu" || d.resolved_at ? "resolved" : "active" }] },
    verificationStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-ver-status", code: d.certainty === "presume" ? "provisional" : "confirmed" }] },
    category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-category", code: "problem-list-item" }] }],
    code: { ...(d.code ? { coding: [{ system: SYS.icd10, code: d.code, display: d.label }, ...sct(d.code)] } : {}), text: d.label },
    subject: ref, ...(d.onset_date ? { onsetDateTime: d.onset_date } : {}), ...(d.resolved_at ? { abatementDateTime: d.resolved_at } : {}), recordedDate: d.created_at,
  }));
}

export async function immunizations(db: Db, pid: string, ref: Ref) {
  const { data } = await db.from("vaccinations").select("id, vaccine, dose, given_on, lot_number, given_elsewhere").eq("patient_id", pid).order("given_on", { ascending: false }).limit(100);
  return ((data ?? []) as { id: string; vaccine: string; dose: string | null; given_on: string; lot_number: string | null; given_elsewhere: boolean }[]).map((v) => ({
    resourceType: "Immunization", id: v.id, status: "completed",
    vaccineCode: { text: `${VACCINES[v.vaccine] ?? v.vaccine}${v.dose ? ` — dose ${v.dose}` : ""}` }, patient: ref, occurrenceDateTime: v.given_on,
    primarySource: !v.given_elsewhere, ...(v.lot_number ? { lotNumber: v.lot_number } : {}),
  }));
}

export async function medications(db: Db, pid: string, ref: Ref) {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const { data } = await db.from("prescription_items").select("id, dose, route, frequency, duration_days, drug:drugs(dci, strength, atc), prescription:prescriptions!inner(patient_id, status, created_at)")
    .eq("prescription.patient_id", pid).neq("prescription.status", "annulee").gte("prescription.created_at", since).limit(100);
  type R = { id: string; dose: string; route: string; frequency: string; duration_days: number; drug: { dci: string; strength: string | null; atc: string | null }; prescription: { status: string; created_at: string } };
  return ((data ?? []) as R[]).map((i) => {
    const end = new Date(new Date(i.prescription.created_at).getTime() + (i.duration_days || 0) * 86_400_000);
    return {
      resourceType: "MedicationStatement", id: i.id, status: end.getTime() > Date.now() ? "active" : "completed",
      medicationCodeableConcept: { text: `${i.drug.dci} ${i.drug.strength ?? ""}`.trim(), ...(i.drug.atc ? { coding: [{ system: SYS.atc, code: i.drug.atc, display: i.drug.dci }] } : {}) },
      subject: ref, effectivePeriod: { start: i.prescription.created_at, end: end.toISOString() },
      dosage: [{ text: `${i.dose}, ${i.route}, ${i.frequency}, ${i.duration_days} jour(s)` }],
    };
  });
}

export function allergies(list: string[] | null, pid: string, ref: Ref) {
  return (list ?? []).map((a, k) => ({
    resourceType: "AllergyIntolerance", id: `${pid}-${k}`,
    clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical", code: "active" }] },
    code: { text: a }, patient: ref,
  }));
}

type P = Parameters<typeof patientResource>[0] & { allergies: string[] | null; national_id?: string | null };
type Clinic = { id: string; name: string; address: string | null; phone: string | null; facility_code: string | null };

export function organizationResource(c: Clinic) {
  return {
    resourceType: "Organization", id: c.id, active: true,
    ...(c.facility_code ? { identifier: [{ system: "https://sante.gouv.sn/fhir/NamingSystem/etablissement", value: c.facility_code }] } : {}),
    type: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/organization-type", code: "prov", display: "Healthcare Provider" }] }],
    name: c.name, ...(c.phone ? { telecom: [{ system: "phone", value: c.phone }] } : {}), ...(c.address ? { address: [{ text: c.address, country: "SN" }] } : {}),
  };
}

/** Résumé patient international (IPS, HL7 FHIR) : Bundle « document » avec sa Composition. */
export async function ipsBundle(db: Db, p: P, clinic: Clinic, base: string, author: string | null) {
  const ref = { reference: `Patient/${p.id}` };
  const [cond, imm, meds, labs] = await Promise.all([conditions(db, p.id, ref), immunizations(db, p.id, ref), medications(db, p.id, ref), labObservations(db, p.id, ref)]);
  const allg = allergies(p.allergies, p.id, ref);
  const pat = patientResource(p) as Record<string, unknown> & { identifier: unknown[] };
  if (p.national_id) pat.identifier.push({ use: "official", system: "https://sante.gouv.sn/fhir/NamingSystem/dpp", value: p.national_id });
  const org = organizationResource(clinic);
  const now = new Date().toISOString();
  const ent = (r: { resourceType: string; id: string }) => ({ reference: `${r.resourceType}/${r.id}` });
  const section = (title: string, code: string, display: string, list: { resourceType: string; id: string }[], none: string) => ({
    title, code: { coding: [{ system: SYS.loinc, code, display }] },
    ...(list.length ? { entry: list.map(ent) } : {
      text: { status: "generated", div: `<div xmlns="http://www.w3.org/1999/xhtml">${none}</div>` },
      emptyReason: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/list-empty-reason", code: "unavailable" }] },
    }),
  });
  const composition = {
    resourceType: "Composition", id: `ips-${p.id}`, status: "final",
    type: { coding: [{ system: SYS.loinc, code: "60591-5", display: "Patient summary Document" }] },
    subject: ref, date: now, author: [{ reference: `Organization/${clinic.id}`, ...(author ? { display: author } : {}) }],
    title: `Résumé patient — ${p.last_name} ${p.first_name}`, custodian: { reference: `Organization/${clinic.id}` },
    section: [
      section("Allergies et intolérances", "48765-2", "Allergies and adverse reactions Document", allg, "Aucune allergie connue."),
      section("Problèmes de santé", "11450-4", "Problem list - Reported", cond, "Aucun problème enregistré."),
      section("Traitements", "10160-0", "History of Medication use Narrative", meds, "Aucun traitement dans les 90 derniers jours."),
      section("Vaccinations", "11369-6", "History of Immunization Narrative", imm, "Aucune vaccination enregistrée."),
      section("Résultats d'examens", "30954-2", "Relevant diagnostic tests/laboratory data Narrative", labs.slice(0, 50), "Aucun résultat validé."),
    ],
  };
  const all: { resourceType: string; id: string }[] = [composition, pat as unknown as { resourceType: string; id: string }, org, ...allg, ...cond, ...meds, ...imm, ...labs.slice(0, 50)];
  return {
    resourceType: "Bundle", id: `ips-${p.id}-${Date.now()}`, type: "document", timestamp: now,
    identifier: { system: "urn:ietf:rfc:3986", value: `urn:uuid:${crypto.randomUUID()}` },
    entry: all.map((r) => ({ fullUrl: `${base}/${r.resourceType}/${r.id}`, resource: r })),
  };
}
