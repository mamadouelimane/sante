import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { SYS, VITAL_LOINC, bundle, outcome, patientResource } from "@/lib/fhir";

// Serveur FHIR R4 en lecture, authentifié par clé d'API d'établissement.
// Le consentement du patient est respecté : un refus de partage rend le dossier invisible.
const JSON_FHIR = { "content-type": "application/fhir+json; charset=utf-8" };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: JSON_FHIR });

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const base = `${req.nextUrl.origin}/api/fhir`;
  if (path[0] === "metadata") return reply(capability(base));

  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!key) return reply(outcome("security", "Clé d'API manquante (en-tête Authorization: Bearer …)"), 401);
  const db = createServiceClient();
  const hash = createHash("sha256").update(key).digest("hex");
  const { data: client } = await db.from("api_clients").select("id, clinic_id, active, created_by").eq("key_hash", hash).maybeSingle();
  if (!client?.active) return reply(outcome("security", "Clé d'API invalide ou révoquée"), 401);
  await db.from("api_clients").update({ last_used_at: new Date().toISOString() }).eq("id", client.id);
  const clinic = client.clinic_id;
  const sp = req.nextUrl.searchParams;
  const log = (patientId: string | null, resource: string) =>
    client.created_by ? db.from("access_log").insert({ clinic_id: clinic, user_id: client.created_by, patient_id: patientId, resource: `api_fhir_${resource}`, resource_id: client.id }) : Promise.resolve();

  const PSEL = "id, first_name, last_name, sex, birth_date, phone, address, nin, file_number, updated_at, share_consent, allergies";
  // patient visible par l'API ? (même établissement, pas de refus de partage)
  async function sharedPatient(id: string) {
    const { data } = await db.from("patients").select(PSEL).eq("clinic_id", clinic).eq("id", id).maybeSingle();
    return data && data.share_consent !== "refuse" ? data : null;
  }
  const [type, id] = path;

  if (type === "Patient") {
    if (id) {
      const p = await sharedPatient(id);
      if (!p) return reply(outcome("not-found", "Patient introuvable ou partage refusé par le patient"), 404);
      await log(p.id, "patient");
      return reply(patientResource(p));
    }
    let q = db.from("patients").select(PSEL).eq("clinic_id", clinic).neq("share_consent", "refuse").limit(50);
    const ident = sp.get("identifier");
    if (ident) {
      const [system, value] = ident.includes("|") ? ident.split("|") : ["", ident];
      if (system === SYS.nin) q = q.eq("nin", value);
      else if (system === SYS.file) q = q.eq("file_number", value);
      else q = q.or(`nin.eq.${value.replace(/[,()]/g, "")},file_number.eq.${value.replace(/[,()]/g, "")}`);
    }
    if (sp.get("family")) q = q.ilike("last_name", `${sp.get("family")!.replace(/[%,()]/g, "")}%`);
    if (sp.get("birthdate")) q = q.eq("birth_date", sp.get("birthdate")!);
    if (!ident && !sp.get("family")) return reply(outcome("too-costly", "Précisez identifier, family ou birthdate"), 400);
    const { data } = await q;
    for (const p of data ?? []) await log(p.id, "recherche");
    return reply(bundle(base, (data ?? []).map(patientResource)));
  }

  const pid = (sp.get("patient") ?? sp.get("subject") ?? "").replace(/^Patient\//, "");
  if (!pid) return reply(outcome("required", "Paramètre patient obligatoire"), 400);
  const patient = await sharedPatient(pid);
  if (!patient) return reply(outcome("not-found", "Patient introuvable ou partage refusé par le patient"), 404);
  await log(pid, type.toLowerCase());
  const ref = { reference: `Patient/${pid}` };

  if (type === "Encounter") {
    const [{ data: opd }, { data: adm }, { data: er }] = await Promise.all([
      db.from("opd_visits").select("id, visit_date, status, reason").eq("patient_id", pid),
      db.from("admissions").select("id, admitted_at, discharged_at, status, reason, diagnosis, ward:wards(name)").eq("patient_id", pid),
      db.from("er_visits").select("id, arrived_at, left_at, status, complaint, triage").eq("patient_id", pid),
    ]);
    const enc = [
      ...(opd ?? []).map((v) => ({ resourceType: "Encounter", id: `opd-${v.id}`, status: v.status === "terminee" ? "finished" : v.status === "annulee" ? "cancelled" : "in-progress",
        class: { system: SYS.actCode, code: "AMB", display: "Consultation externe" }, subject: ref, period: { start: v.visit_date }, ...(v.reason ? { reasonCode: [{ text: v.reason }] } : {}) })),
      ...(adm ?? []).map((a) => ({ resourceType: "Encounter", id: `adm-${a.id}`, status: a.status === "en_cours" ? "in-progress" : "finished",
        class: { system: SYS.actCode, code: "IMP", display: "Hospitalisation" }, subject: ref, period: { start: a.admitted_at, ...(a.discharged_at ? { end: a.discharged_at } : {}) },
        ...(a.diagnosis || a.reason ? { reasonCode: [{ text: a.diagnosis ?? a.reason }] } : {}), serviceType: { text: (a.ward as unknown as { name: string } | null)?.name } })),
      ...(er ?? []).map((e) => ({ resourceType: "Encounter", id: `er-${e.id}`, status: e.status === "sorti" ? "finished" : "in-progress",
        class: { system: SYS.actCode, code: "EMER", display: "Urgences" }, subject: ref, period: { start: e.arrived_at, ...(e.left_at ? { end: e.left_at } : {}) },
        priority: { text: `Tri N${e.triage}` }, reasonCode: [{ text: e.complaint }] })),
    ];
    return reply(bundle(base, enc));
  }

  if (type === "Observation") {
    const { data } = await db.from("vitals").select("*").eq("patient_id", pid).order("taken_at", { ascending: false }).limit(100);
    const obs = (data ?? []).flatMap((v) => VITAL_LOINC.filter(([k]) => v[k] !== null && v[k] !== undefined).map(([k, code, display, unit]) => ({
      resourceType: "Observation", id: `${v.id}-${k}`, status: "final",
      category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "vital-signs" }] }],
      code: { coding: [{ system: SYS.loinc, code, display }] }, subject: ref, effectiveDateTime: v.taken_at,
      valueQuantity: { value: Number(v[k]), unit, system: "http://unitsofmeasure.org", code: unit },
    })));
    // résultats de laboratoire validés, codés en LOINC quand le paramètre l'est
    const { data: labs } = await db.from("lab_orders").select("id, res:lab_results!inner(results, validated_at), items:lab_order_items(id, test_name, parameters, test:lab_tests(parameters))")
      .eq("patient_id", pid).eq("status", "validee").order("created_at", { ascending: false }).limit(50);
    type LP = { name: string; unit?: string; min?: number | null; max?: number | null; loinc?: string | null };
    type LO = { id: string; res: { results: Record<string, Record<string, string>>; validated_at: string | null } | null; items: { id: string; test_name: string; parameters: LP[]; test: { parameters: LP[] } | null }[] };
    const labObs = ((labs ?? []) as unknown as LO[]).flatMap((o) => o.items.flatMap((it) => {
      const params: LP[] = Array.isArray(it.parameters) && it.parameters.length ? it.parameters : [{ name: "Résultat" }];
      return params.flatMap((pp) => {
        const raw = o.res?.results?.[it.id]?.[pp.name];
        if (raw === undefined || raw === null || String(raw).trim() === "") return [];
        const code = pp.loinc ?? (it.test?.parameters ?? []).find((x) => x.name === pp.name)?.loinc ?? null;
        const n = parseFloat(String(raw).replace(",", "."));
        const numeric = /^[<>]?\s*-?\d+([.,]\d+)?$/.test(String(raw).trim()) && Number.isFinite(n);
        return [{
          resourceType: "Observation", id: `lab-${it.id}-${encodeURIComponent(pp.name).slice(0, 40)}`, status: "final",
          category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "laboratory" }] }],
          code: { ...(code ? { coding: [{ system: SYS.loinc, code, display: pp.name }] } : {}), text: `${it.test_name} — ${pp.name}` },
          subject: ref, ...(o.res?.validated_at ? { effectiveDateTime: o.res.validated_at, issued: o.res.validated_at } : {}),
          ...(numeric ? { valueQuantity: { value: n, ...(pp.unit ? { unit: pp.unit } : {}) } } : { valueString: String(raw) }),
          ...((pp.min ?? null) !== null || (pp.max ?? null) !== null ? { referenceRange: [{ ...(pp.min != null ? { low: { value: pp.min, ...(pp.unit ? { unit: pp.unit } : {}) } } : {}), ...(pp.max != null ? { high: { value: pp.max, ...(pp.unit ? { unit: pp.unit } : {}) } } : {}) }] } : {}),
        }];
      });
    }));
    return reply(bundle(base, [...obs, ...labObs]));
  }

  if (type === "MedicationRequest") {
    const { data } = await db.from("prescription_items").select("id, dose, route, frequency, duration_days, quantity, drug:drugs(dci, strength, atc), prescription:prescriptions!inner(patient_id, status, created_at)").eq("prescription.patient_id", pid);
    type R = { id: string; dose: string; route: string; frequency: string; duration_days: number; quantity: number; drug: { dci: string; strength: string | null; atc: string | null }; prescription: { status: string; created_at: string } };
    const mr = ((data ?? []) as unknown as R[]).map((i) => ({
      resourceType: "MedicationRequest", id: i.id, status: i.prescription.status === "annulee" ? "cancelled" : i.prescription.status === "dispensee" ? "completed" : "active", intent: "order",
      medicationCodeableConcept: { text: `${i.drug.dci} ${i.drug.strength ?? ""}`.trim(), ...(i.drug.atc ? { coding: [{ system: SYS.atc, code: i.drug.atc, display: i.drug.dci }] } : {}) },
      subject: ref, authoredOn: i.prescription.created_at,
      dosageInstruction: [{ text: `${i.dose}, ${i.route}, ${i.frequency}, ${i.duration_days} jour(s)` }],
      dispenseRequest: { quantity: { value: i.quantity } },
    }));
    return reply(bundle(base, mr));
  }

  if (type === "AllergyIntolerance") {
    const al = (patient.allergies ?? []).map((a: string, k: number) => ({
      resourceType: "AllergyIntolerance", id: `${pid}-${k}`, clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical", code: "active" }] },
      code: { text: a }, patient: ref,
    }));
    return reply(bundle(base, al));
  }

  return reply(outcome("not-supported", `Ressource ${type} non prise en charge`), 404);
}

function capability(base: string) {
  const search = (names: string[]) => names.map((n) => ({ name: n, type: n === "birthdate" ? "date" : n === "patient" ? "reference" : "token" }));
  return {
    resourceType: "CapabilityStatement", status: "active", date: new Date().toISOString().slice(0, 10), kind: "instance", fhirVersion: "4.0.1", format: ["json"],
    software: { name: "Gravity Santé" }, implementation: { description: "Serveur FHIR R4 de l'établissement (lecture)", url: base },
    rest: [{ mode: "server", security: { description: "Clé d'API d'établissement (Authorization: Bearer). Le refus de partage exprimé par le patient est respecté." },
      resource: [
        { type: "Patient", interaction: [{ code: "read" }, { code: "search-type" }], searchParam: search(["identifier", "family", "birthdate"]) },
        { type: "Encounter", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "Observation", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "MedicationRequest", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "AllergyIntolerance", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
      ] }],
  };
}
