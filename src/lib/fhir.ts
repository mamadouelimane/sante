// Correspondances entre le modèle Gravity Santé et HL7 FHIR R4.
export const SYS = {
  nin: "https://sante.gouv.sn/fhir/NamingSystem/nin",
  file: "https://gravity-sante.sn/fhir/NamingSystem/dossier",
  loinc: "http://loinc.org",
  atc: "http://www.whocc.no/atc",
  icd10: "http://hl7.org/fhir/sid/icd-10",
  actCode: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
};

export const VITAL_LOINC: [string, string, string, string][] = [
  ["sys", "8480-6", "Pression artérielle systolique", "mm[Hg]"],
  ["dia", "8462-4", "Pression artérielle diastolique", "mm[Hg]"],
  ["hr", "8867-4", "Fréquence cardiaque", "/min"],
  ["rr", "9279-1", "Fréquence respiratoire", "/min"],
  ["spo2", "59408-5", "Saturation en oxygène (oxymétrie de pouls)", "%"],
  ["temp", "8310-5", "Température corporelle", "Cel"],
  ["weight", "29463-7", "Poids corporel", "kg"],
];

type P = { id: string; first_name: string; last_name: string; sex: string | null; birth_date: string | null; phone: string | null; address: string | null; nin: string | null; file_number: string; updated_at: string };
export function patientResource(p: P) {
  return {
    resourceType: "Patient", id: p.id, meta: { lastUpdated: p.updated_at },
    identifier: [
      { use: "usual", system: SYS.file, value: p.file_number },
      ...(p.nin ? [{ use: "official", system: SYS.nin, value: p.nin }] : []),
    ],
    name: [{ use: "official", family: p.last_name, given: [p.first_name] }],
    gender: p.sex === "F" ? "female" : p.sex === "M" ? "male" : "unknown",
    ...(p.birth_date ? { birthDate: p.birth_date } : {}),
    ...(p.phone ? { telecom: [{ system: "phone", value: p.phone }] } : {}),
    ...(p.address ? { address: [{ text: p.address, country: "SN" }] } : {}),
  };
}

export function bundle(base: string, entries: { resourceType: string; id: string }[]) {
  return {
    resourceType: "Bundle", type: "searchset", total: entries.length,
    entry: entries.map((r) => ({ fullUrl: `${base}/${r.resourceType}/${r.id}`, resource: r, search: { mode: "match" } })),
  };
}

export function outcome(code: string, text: string) {
  return { resourceType: "OperationOutcome", issue: [{ severity: "error", code, diagnostics: text }] };
}
