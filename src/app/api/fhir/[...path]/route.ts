import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { SYS, VITAL_LOINC, bundle, outcome, patientResource } from "@/lib/fhir";
import { SYS_ORDER, conditions, immunizations, ipsBundle, labObservations, organizationResource } from "@/lib/fhir-clinical";
import { PROFESSION } from "@/lib/professions";
import { loincByCode } from "@/lib/loinc";
import { CLAIM_SELECT, claimResource } from "@/lib/fhir-claim";
import { ATC_GROUPS, SYS_SNOMED, icdForSnomed, snomedForIcd } from "@/lib/terminology";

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

  const PSEL = "id, first_name, last_name, sex, birth_date, phone, address, nin, national_id, file_number, updated_at, share_consent, allergies";
  // patient visible par l'API ? (même établissement, pas de refus de partage)
  async function sharedPatient(id: string) {
    const { data } = await db.from("patients").select(PSEL).eq("clinic_id", clinic).eq("id", id).maybeSingle();
    return data && data.share_consent !== "refuse" ? data : null;
  }
  const [type, id] = path;
  const { data: clinicRow } = await db.from("clinics").select("id, name, address, phone, facility_code").eq("id", clinic).single();

  // ---- terminologies : CodeSystem/$lookup et ConceptMap/$translate
  if (type === "CodeSystem" && id === "$lookup") {
    const system = sp.get("system") ?? "", code = (sp.get("code") ?? "").trim();
    if (!system || !code) return reply(outcome("required", "Paramètres system et code obligatoires"), 400);
    let display: string | null = null;
    const props: { name: string; valueString: string }[] = [];
    if (system === SYS.icd10) {
      const { data } = await db.from("icd10").select("label, chapter, notifiable").eq("code", code.toUpperCase()).maybeSingle();
      if (data) { display = data.label; props.push({ name: "chapter", valueString: data.chapter }); if (data.notifiable) props.push({ name: "notifiable", valueString: "true" }); }
    } else if (system === SYS.loinc) {
      const l = loincByCode(code); if (l) { display = l.label; if (l.unit) props.push({ name: "unit", valueString: l.unit }); }
    } else if (system === SYS.atc) {
      const c = code.toUpperCase();
      if (ATC_GROUPS[c]) display = ATC_GROUPS[c];
      else { const { data } = await db.from("national_drugs").select("dci").eq("atc", c).limit(1); if (data?.length) display = data[0].dci; }
    } else if (system === SYS_SNOMED) {
      const m = icdForSnomed(code)[0]; if (m) display = m.display;
    } else return reply(outcome("not-supported", `Système ${system} non pris en charge`), 400);
    if (!display) return reply(outcome("not-found", `Code ${code} inconnu dans ${system}`), 404);
    return reply({ resourceType: "Parameters", parameter: [{ name: "name", valueString: system }, { name: "display", valueString: display },
      ...props.map((p) => ({ name: "property", part: [{ name: "code", valueCode: p.name }, { name: "value", valueString: p.valueString }] }))] });
  }
  if (type === "ConceptMap" && id === "$translate") {
    const system = sp.get("system") ?? "", code = (sp.get("code") ?? "").trim(), target = sp.get("target") ?? sp.get("targetsystem");
    if (!system || !code) return reply(outcome("required", "Paramètres system et code obligatoires"), 400);
    let matches: { equivalence: string; concept: { system: string; code: string; display: string } }[] = [];
    if (system === SYS.icd10 && (!target || target === SYS_SNOMED)) {
      const m = snomedForIcd(code);
      const { data: rej } = m ? await db.from("terminology_reviews").select("id").eq("clinic_id", clinic).eq("system", "snomed").eq("source_code", m.icd).eq("status", "rejete").maybeSingle() : { data: null };
      if (m && !rej) matches = [{ equivalence: m.eq, concept: { system: SYS_SNOMED, code: m.sct, display: m.display } }];
    } else if (system === SYS_SNOMED && (!target || target === SYS.icd10)) {
      const inv = { wider: "narrower", narrower: "wider" } as Record<string, string>;
      matches = icdForSnomed(code).map((m) => ({ equivalence: inv[m.eq] ?? m.eq, concept: { system: SYS.icd10, code: m.icd, display: m.display } }));
    } else return reply(outcome("not-supported", "Traductions disponibles : CIM-10 ↔ SNOMED CT"), 400);
    return reply({ resourceType: "Parameters", parameter: [{ name: "result", valueBoolean: matches.length > 0 },
      ...(matches.length ? [] : [{ name: "message", valueString: "Aucune correspondance" }]),
      ...matches.map((m) => ({ name: "match", part: [{ name: "equivalence", valueCode: m.equivalence }, { name: "concept", valueCoding: m.concept }] }))] });
  }

  // ---- registres : établissement, unités de soins, professionnels
  if (type === "Organization") {
    const { data: partners } = await db.from("partner_facilities").select("id, name, level, region, district, phone").eq("clinic_id", clinic).eq("active", true);
    const orgs = [organizationResource(clinicRow!), ...(partners ?? []).map((f: { id: string; name: string; level: string | null; region: string | null; district: string | null; phone: string | null }) => ({
      resourceType: "Organization", id: f.id, active: true, name: f.name,
      type: [{ text: f.level ? `Établissement partenaire (${f.level})` : "Établissement partenaire" }],
      ...(f.phone ? { telecom: [{ system: "phone", value: f.phone }] } : {}),
      address: [{ ...(f.district ? { district: f.district } : {}), ...(f.region ? { state: f.region } : {}), country: "SN" }],
    }))];
    const list = id ? orgs.filter((o) => o.id === id) : orgs;
    if (id && !list.length) return reply(outcome("not-found", "Organisation introuvable"), 404);
    return reply(id ? list[0] : bundle(base, list));
  }
  if (type === "Location") {
    const { data: wards } = await db.from("wards").select("id, name, kind, active, beds(status)").eq("clinic_id", clinic);
    type W = { id: string; name: string; kind: string; active: boolean; beds: { status: string }[] };
    const locs = ((wards ?? []) as W[]).map((w) => ({
      resourceType: "Location", id: w.id, status: w.active ? "active" : "inactive", name: w.name, mode: "instance",
      type: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/v3-RoleCode", code: w.kind === "urgences" ? "ER" : w.kind === "reanimation" ? "ICU" : w.kind === "pediatrie" ? "PEDU" : w.kind === "chirurgie" ? "SU" : w.kind === "maternite" ? "OB" : "HU" }], text: w.kind }],
      physicalType: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/location-physical-type", code: "wa", display: "Ward" }] },
      managingOrganization: { reference: `Organization/${clinic}` },
      extension: [{ url: "https://gravity-sante.sn/fhir/StructureDefinition/lits", extension: [
        { url: "total", valueInteger: w.beds.length }, { url: "libres", valueInteger: w.beds.filter((b) => b.status === "libre").length }] }],
    }));
    const list = id ? locs.filter((l) => l.id === id) : locs;
    if (id && !list.length) return reply(outcome("not-found", "Unité introuvable"), 404);
    return reply(id ? list[0] : bundle(base, list));
  }
  if (type === "Practitioner") {
    let q = db.from("profiles").select("id, full_name, profession, specialty, order_body, order_number, license_until, order_verified_at, active").eq("clinic_id", clinic).not("profession", "is", null);
    if (id) q = q.eq("id", id);
    if (sp.get("identifier")) q = q.eq("order_number", (sp.get("identifier")!.split("|").pop() ?? "").trim());
    const { data: pros } = await q.limit(500);
    type Pr = { id: string; full_name: string; profession: string; specialty: string | null; order_body: string | null; order_number: string | null; license_until: string | null; order_verified_at: string | null; active: boolean };
    const res = ((pros ?? []) as Pr[]).map((x) => {
      const parts = x.full_name.replace(/^(Dr|Pr)\.?\s+/i, "").split(/\s+/);
      return {
        resourceType: "Practitioner", id: x.id, active: x.active,
        ...(x.order_number ? { identifier: [{ system: SYS_ORDER, value: x.order_number, ...(x.order_body ? { assigner: { display: x.order_body } } : {}) }] } : {}),
        name: [{ text: x.full_name, family: parts.slice(-1)[0], given: parts.slice(0, -1) }],
        qualification: [{
          code: { text: `${PROFESSION[x.profession]?.label ?? x.profession}${x.specialty ? ` — ${x.specialty}` : ""}` },
          ...(x.license_until ? { period: { end: x.license_until } } : {}),
          ...(x.order_body ? { issuer: { display: x.order_body } } : {}),
          extension: [{ url: "https://gravity-sante.sn/fhir/StructureDefinition/inscription-verifiee", valueBoolean: !!x.order_verified_at }],
        }],
      };
    });
    if (id && !res.length) return reply(outcome("not-found", "Professionnel introuvable"), 404);
    return reply(id ? res[0] : bundle(base, res));
  }

  if (type === "Patient" && id && path[2] === "$summary") {
    const p = await sharedPatient(id);
    if (!p) return reply(outcome("not-found", "Patient introuvable ou partage refusé par le patient"), 404);
    await log(p.id, "ips");
    return reply(await ipsBundle(db, p, clinicRow!, base, null));
  }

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

  // ---- demandes de remboursement (Claim) : factures prises en charge par un organisme payeur
  if (type === "Claim") {
    const SEL = `${CLAIM_SELECT}, payer_status, rejection_reason, payer:payers(id, name)`;
    type C = Parameters<typeof claimResource>[0] & { payer_status: string; rejection_reason: string | null; payer: { id: string; name: string } };
    const toRes = (c: C) => {
      const r = claimResource(c, clinicRow!, c.payer);
      return { ...r, ...(c.payer_status === "annulee" ? { status: "cancelled" } : {}),
        extension: [...r.extension, { url: "https://gravity-sante.sn/fhir/StructureDefinition/etat-tiers-payant", valueCode: c.payer_status },
          ...(c.rejection_reason ? [{ url: "https://gravity-sante.sn/fhir/StructureDefinition/motif-rejet", valueString: c.rejection_reason }] : [])] };
    };
    if (id) {
      const { data } = await db.from("invoices").select(SEL).eq("clinic_id", clinic).eq("id", id).not("payer_id", "is", null).neq("status", "annulee").maybeSingle();
      const c = data as unknown as C | null;
      if (!c?.patient || !(await sharedPatient(c.patient.id))) return reply(outcome("not-found", "Demande de remboursement introuvable ou partage refusé par le patient"), 404);
      await log(c.patient.id, "claim");
      return reply(toRes(c));
    }
    const cp = (sp.get("patient") ?? "").replace(/^Patient\//, "");
    if (!cp) return reply(outcome("required", "Paramètre patient obligatoire"), 400);
    if (!(await sharedPatient(cp))) return reply(outcome("not-found", "Patient introuvable ou partage refusé par le patient"), 404);
    let q = db.from("invoices").select(SEL).eq("clinic_id", clinic).eq("patient_id", cp).not("payer_id", "is", null).neq("status", "annulee").order("issued_at", { ascending: false }).limit(100);
    const created = sp.get("created");
    if (created && /^(ge|le|gt|lt)?\d{4}-\d{2}-\d{2}$/.test(created)) {
      const op = /^[a-z]{2}/.test(created) ? created.slice(0, 2) : "eq"; const d = created.replace(/^[a-z]{2}/, "");
      q = op === "ge" ? q.gte("issued_at", d) : op === "le" ? q.lte("issued_at", `${d}T23:59:59`) : op === "gt" ? q.gt("issued_at", `${d}T23:59:59`) : op === "lt" ? q.lt("issued_at", d) : q.gte("issued_at", d).lte("issued_at", `${d}T23:59:59`);
    }
    const { data } = await q;
    await log(cp, "claim");
    return reply(bundle(base, ((data ?? []) as unknown as C[]).map(toRes)));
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
    const labObs = await labObservations(db, pid, ref);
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

  if (type === "Condition") return reply(bundle(base, await conditions(db, pid, ref)));
  if (type === "Immunization") return reply(bundle(base, await immunizations(db, pid, ref)));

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
        { type: "Patient", interaction: [{ code: "read" }, { code: "search-type" }], searchParam: search(["identifier", "family", "birthdate"]),
          operation: [{ name: "summary", definition: "http://hl7.org/fhir/uv/ips/OperationDefinition/summary" }] },
        { type: "Encounter", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "Observation", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "MedicationRequest", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "AllergyIntolerance", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "Condition", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "Immunization", interaction: [{ code: "search-type" }], searchParam: search(["patient"]) },
        { type: "Claim", interaction: [{ code: "read" }, { code: "search-type" }], searchParam: [{ name: "patient", type: "reference" }, { name: "created", type: "date" }] },
        { type: "Organization", interaction: [{ code: "read" }, { code: "search-type" }] },
        { type: "Location", interaction: [{ code: "read" }, { code: "search-type" }] },
        { type: "Practitioner", interaction: [{ code: "read" }, { code: "search-type" }], searchParam: search(["identifier"]) },
        { type: "CodeSystem", operation: [{ name: "lookup", definition: "http://hl7.org/fhir/OperationDefinition/CodeSystem-lookup" }] },
        { type: "ConceptMap", operation: [{ name: "translate", definition: "http://hl7.org/fhir/OperationDefinition/ConceptMap-translate" }] },
      ] }],
  };
}
