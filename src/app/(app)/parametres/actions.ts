"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { sendDhis2 } from "@/lib/dhis2-send";
import { PROFESSION } from "@/lib/professions";
import { str, toInt } from "@/lib/format";
import { ALL_ROLES, type Role } from "@/lib/types";
import { loincCheckOk, suggestLoinc } from "@/lib/loinc";
import { paramsOf, parseParams } from "@/lib/lab";
import { passwordProblem } from "@/lib/password";

const ROLES: Role[] = ALL_ROLES;
function back(path: string, err?: string | null): never {
  revalidatePath(path);
  redirect(err ? `${path}?erreur=${encodeURIComponent(err)}` : `${path}?ok=1`);
}

export async function updateClinic(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("clinics").update({
    name: str(f.get("name")) ?? staff.clinic.name, address: str(f.get("address")), phone: str(f.get("phone")),
    email: str(f.get("email")), logo_url: str(f.get("logo_url")),
  }).eq("id", staff.clinic_id);
  back("/parametres", error?.message);
}

// ---- départements
export async function saveDepartment(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const code = str(f.get("code"))?.toUpperCase() ?? null;
  if (!id && code && !/^[A-Z0-9][A-Z0-9_-]{1,19}$/.test(code)) {
    back("/parametres/departements", "Utilisez un code de 2 à 20 caractères (lettres, chiffres, tirets ou traits de soulignement).");
  }
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", description: str(f.get("description")), parent_id: str(f.get("parent_id")), active: f.get("active") !== "0" };
  const { error } = id ? await supabase.from("departments").update(row).eq("id", id) : await supabase.from("departments").insert({ ...row, code });
  back("/parametres/departements", error?.code === "23505" ? "Ce département existe déjà." : error?.message);
}

// ---- services
export async function saveService(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", price: Math.max(0, toInt(f.get("price"))), department_id: str(f.get("department_id")), active: f.get("active") !== "0" };
  const { error } = id ? await supabase.from("services").update(row).eq("id", id) : await supabase.from("services").insert(row);
  back("/parametres/services", error?.message);
}

// ---- forfaits
export async function savePackage(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", price: Math.max(0, toInt(f.get("price"))), active: f.get("active") !== "0" };
  const res = id ? await supabase.from("packages").update(row).eq("id", id).select("id").single() : await supabase.from("packages").insert(row).select("id").single();
  if (res.error) back("/parametres/forfaits", res.error.message);
  const pid = res.data!.id;
  const services = f.getAll("services").map(String);
  await supabase.from("package_services").delete().eq("package_id", pid);
  if (services.length) await supabase.from("package_services").insert(services.map((s) => ({ package_id: pid, service_id: s, clinic_id: staff.clinic_id })));
  back("/parametres/forfaits");
}

// ---- examens : une ligne par paramètre « Nom | unité | min | max »
export async function saveLabTest(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const params = parseParams(String(f.get("parameters") ?? ""));
  const badCode = params.find((p) => p.loinc && !loincCheckOk(p.loinc));
  if (badCode) back("/parametres/examens", `Code LOINC invalide pour « ${badCode.name} » : ${badCode.loinc} (format 1234-5, chiffre de contrôle à vérifier).`);
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", price: Math.max(0, toInt(f.get("price"))), parameters: params, active: f.get("active") !== "0" };
  const { error } = id ? await supabase.from("lab_tests").update(row).eq("id", id) : await supabase.from("lab_tests").insert(row);
  back("/parametres/examens", error?.message);
}

/** Applique les codes LOINC proposés aux paramètres qui n'en ont pas (validation par le biologiste). */
export async function acceptLoincSuggestions() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data: tests } = await supabase.from("lab_tests").select("id, name, parameters");
  let n = 0;
  for (const t of tests ?? []) {
    const list = paramsOf(t.parameters);
    if (!Array.isArray(t.parameters) || !t.parameters.length) continue;
    let changed = false;
    const next = list.map((p) => {
      if (p.loinc) return p;
      const s = suggestLoinc(p.name, t.name);
      if (!s) return p;
      changed = true; n++;
      return { ...p, loinc: s.code };
    });
    if (changed) {
      const { error } = await supabase.from("lab_tests").update({ parameters: next }).eq("id", t.id);
      if (error) back("/parametres/examens", error.message);
    }
  }
  redirect(`/parametres/examens?loinc=${n}`);
}

/** Catalogue de départ courant au Sénégal : prix indicatifs, à ajuster. */
export async function seedCatalog() {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const c = staff.clinic_id;
  // les services hospitaliers et leurs actes sont créés avec l'établissement : on complète les soins courants
  const { data: deps } = await supabase.from("departments").select("id, code").in("code", ["CEX", "GYN"]);
  const dep = (code: string) => deps?.find((d) => d.code === code)?.id ?? null;
  const { data: existing } = await supabase.from("services").select("name");
  const have = new Set((existing ?? []).map((x) => x.name));
  const acts = [
    { name: "Pansement simple", price: 3000, department_id: dep("CEX") },
    { name: "Injection", price: 1500, department_id: dep("CEX") },
    { name: "Perfusion", price: 5000, department_id: dep("CEX") },
    { name: "Échographie obstétricale", price: 15000, department_id: dep("GYN") },
  ].filter((a) => !have.has(a.name));
  if (acts.length) await supabase.from("services").insert(acts.map((a) => ({ ...a, clinic_id: c })));
  await supabase.from("lab_tests").insert([
    { name: "Numération formule sanguine (NFS)", price: 6000, parameters: parseParams("Globules blancs | 10³/µL | 4 | 10\nGlobules rouges | 10⁶/µL | 4 | 5,5\nHémoglobine | g/dL | 12 | 16\nHématocrite | % | 36 | 46\nPlaquettes | 10³/µL | 150 | 400") },
    { name: "Goutte épaisse (paludisme)", price: 2000, parameters: parseParams("Résultat\nDensité parasitaire | /µL") },
    { name: "TDR paludisme", price: 1500, parameters: parseParams("Résultat") },
    { name: "Glycémie à jeun", price: 2000, parameters: parseParams("Glycémie | g/L | 0,7 | 1,1") },
    { name: "Créatinine", price: 3000, parameters: parseParams("Créatinine | mg/L | 6 | 12") },
    { name: "Transaminases (ASAT/ALAT)", price: 6000, parameters: parseParams("ASAT | UI/L | 0 | 40\nALAT | UI/L | 0 | 40") },
    { name: "Groupe sanguin / Rhésus", price: 3000, parameters: parseParams("Groupe\nRhésus") },
    { name: "Sérologie VIH", price: 3000, parameters: parseParams("Résultat") },
    { name: "Test de grossesse (β-hCG)", price: 3000, parameters: parseParams("Résultat") },
    { name: "Examen cytobactériologique des urines (ECBU)", price: 7000, parameters: parseParams("Leucocytes | /mm³ | 0 | 10\nHématies | /mm³ | 0 | 10\nCulture") },
  ].map((t) => ({ ...t, clinic_id: c })));
  back("/parametres");
}

// ---- personnel
export async function createStaff(f: FormData) {
  const staff = await requireRole(["admin"]);
  const email = str(f.get("email"));
  const password = String(f.get("password") ?? "");
  const role = String(f.get("role")) as Role;
  if (!email || !ROLES.includes(role)) back("/parametres/personnel", "Email et rôle obligatoires.");
  const problem = passwordProblem(password);
  if (problem) back("/parametres/personnel", problem);
  let admin;
  try { admin = createServiceClient(); } catch (e) { back("/parametres/personnel", (e as Error).message); }
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) back("/parametres/personnel", error.message.includes("already") ? "Un compte existe déjà avec cet email." : error.message);
  const { error: e2 } = await admin.from("profiles").insert({
    id: data.user.id, clinic_id: staff.clinic_id, email, role,
    full_name: str(f.get("full_name")) ?? email, phone: str(f.get("phone")),
    department_id: str(f.get("department_id")), consultation_fee: Math.max(0, toInt(f.get("consultation_fee"))),
  });
  if (e2) { await admin.auth.admin.deleteUser(data.user.id); back("/parametres/personnel", e2.message); }
  back("/parametres/personnel");
}

export async function updateStaff(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = String(f.get("id"));
  const role = String(f.get("role")) as Role;
  if (id === staff.id && (role !== "admin" || f.get("active") === "0")) back("/parametres/personnel", "Vous ne pouvez pas retirer vos propres droits d'administrateur.");
  const { error } = await supabase.from("profiles").update({
    full_name: str(f.get("full_name")) ?? "", phone: str(f.get("phone")), role: ROLES.includes(role) ? role : "accueil",
    department_id: str(f.get("department_id")), consultation_fee: Math.max(0, toInt(f.get("consultation_fee"))), active: f.get("active") !== "0",
    unit_scope: f.get("unit_scope") === "1", ward_ids: f.getAll("ward_ids").map(String).filter(Boolean),
    profession: str(f.get("profession")), specialty: str(f.get("specialty")), order_body: str(f.get("order_body")) ?? (PROFESSION[String(f.get("profession"))]?.body || null), order_number: str(f.get("order_number")),
    license_until: str(f.get("license_until")), ...(f.get("order_verified") === "1" ? { order_verified_at: new Date().toISOString() } : f.get("order_verified") === "0" ? { order_verified_at: null } : {}),
  }).eq("id", id);
  if (!error && f.get("unit_scope") === "1" && !f.getAll("ward_ids").length) back("/parametres/personnel", "Accès limité enregistré sans unité : ce soignant ne verra que les urgences et ses propres patients du jour.");
  back("/parametres/personnel", error?.message);
}

// ---- organismes payeurs
export async function savePayer(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const kind = str(f.get("kind")) ?? "csu";
  const row = {
    clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", kind: ["csu", "ipm", "assurance", "etat", "entreprise"].includes(kind) ? kind : "csu",
    rate: Math.max(0, Math.min(100, toInt(f.get("rate"), 80))), delay_days: Math.max(0, toInt(f.get("delay_days"), 60)), active: f.get("active") !== "0",
    annual_ceiling: toInt(f.get("annual_ceiling"), 0) > 0 ? toInt(f.get("annual_ceiling"), 0) : null, voucher_required: f.get("voucher_required") === "1",
  };
  const { error } = id ? await supabase.from("payers").update(row).eq("id", id) : await supabase.from("payers").insert(row);
  if (!error && id) await supabase.rpc("payer_recompute_open", { p_payer: id });
  back("/parametres/payeurs", error?.code === "23505" ? "Cet organisme existe déjà." : error?.message);
}

// ---- unités et lits
export async function saveWard(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = {
    clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", kind: str(f.get("kind")) ?? "medecine",
    daily_rate: Math.max(0, toInt(f.get("daily_rate"), 10000)), active: f.get("active") !== "0",
  };
  const { data, error } = id ? await supabase.from("wards").update(row).eq("id", id).select("id").single() : await supabase.from("wards").insert(row).select("id").single();
  if (error) back("/parametres/unites", error.code === "23505" ? "Cette unité existe déjà." : error.message);
  const add = Math.min(60, Math.max(0, toInt(f.get("add_beds"), 0)));
  if (add > 0) {
    const prefix = (str(f.get("prefix")) ?? row.name.slice(0, 1)).toUpperCase().slice(0, 3);
    const { data: existing } = await supabase.from("beds").select("number").eq("ward_id", data!.id);
    const taken = new Set((existing ?? []).map((b) => b.number));
    const rows = [];
    for (let i = 1; rows.length < add && i < 500; i++) {
      const n = prefix + String(i).padStart(2, "0");
      if (!taken.has(n)) rows.push({ clinic_id: staff.clinic_id, ward_id: data!.id, number: n, room: `Salle ${Math.floor((i - 1) / 4) + 1}` });
    }
    const { error: e2 } = await supabase.from("beds").insert(rows);
    if (e2) back("/parametres/unites", e2.message);
  }
  back("/parametres/unites");
}

export async function deleteBed(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const { data: b } = await supabase.from("beds").select("status").eq("id", id ?? "").maybeSingle();
  if (!b) back("/parametres/unites", "Lit introuvable.");
  if (b!.status === "occupe") back("/parametres/unites", "Impossible de supprimer un lit occupé.");
  const { error } = await supabase.from("beds").delete().eq("id", id!);
  back("/parametres/unites", error ? "Ce lit a un historique de séjours : bloquez-le plutôt que de le supprimer." : null);
}

// ---- interopérabilité : clés d'API FHIR, code DHIS2
export async function createApiKey(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const name = str(f.get("name"));
  if (!name) back("/parametres/interoperabilite", "Nommez le système qui utilisera la clé.");
  const { randomBytes, createHash } = await import("node:crypto");
  const key = `gs_${randomBytes(24).toString("base64url")}`;
  const { error } = await supabase.from("api_clients").insert({
    clinic_id: staff.clinic_id, name, key_prefix: key.slice(0, 10), key_hash: createHash("sha256").update(key).digest("hex"), created_by: staff.id,
  });
  if (error) back("/parametres/interoperabilite", error.message);
  redirect(`/parametres/interoperabilite?cle=${encodeURIComponent(key)}`);
}

export async function revokeApiKey(id: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  await supabase.from("api_clients").update({ active: false }).eq("id", id);
  back("/parametres/interoperabilite");
}

export async function saveDhis2(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  await supabase.from("clinics").update({ dhis2_org_unit: str(f.get("org_unit")), facility_code: str(f.get("facility_code")) }).eq("id", staff.clinic_id);
  const rows: { clinic_id: string; indicator: string; data_element: string; category_option_combo: string | null }[] = [];
  const empty: string[] = [];
  for (const [k, v] of f.entries()) {
    const m = /^de_(.+)$/.exec(k);
    if (!m) continue;
    const de = String(v).trim();
    if (de) rows.push({ clinic_id: staff.clinic_id, indicator: m[1], data_element: de, category_option_combo: str(f.get(`coc_${m[1]}`)) });
    else empty.push(m[1]);
  }
  if (rows.length) {
    const { error } = await supabase.from("dhis2_mappings").upsert(rows);
    if (error) back("/parametres/interoperabilite", error.message);
  }
  if (empty.length) await supabase.from("dhis2_mappings").delete().in("indicator", empty);
  back("/parametres/interoperabilite");
}

// ---- tarifs et gratuités
const TARIFF_KINDS = ["consultation", "service", "forfait", "examen"];

export async function saveTariffCategory(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const isDefault = f.get("is_default") === "1";
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", coefficient: Math.max(0, Math.min(500, toInt(f.get("coefficient"), 100))), active: f.get("active") !== "0" };
  if (!row.name) back("/parametres/tarifs", "Nom obligatoire.");
  if (isDefault && !row.active) back("/parametres/tarifs", "La catégorie par défaut doit rester active.");
  if (isDefault) await supabase.from("tariff_categories").update({ is_default: false }).eq("is_default", true).neq("id", id ?? "00000000-0000-0000-0000-000000000000");
  const { error } = id ? await supabase.from("tariff_categories").update({ ...row, ...(isDefault ? { is_default: true } : {}) }).eq("id", id)
    : await supabase.from("tariff_categories").insert({ ...row, is_default: isDefault });
  back("/parametres/tarifs", error?.code === "23505" ? "Cette catégorie existe déjà." : error?.message);
}

export async function saveTariffPrice(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const [kind, ref_id] = String(f.get("item") ?? "").split(":");
  const label = str(f.get("label")) ?? "";
  const category_id = str(f.get("category_id"));
  if (!category_id || !TARIFF_KINDS.includes(kind) || !ref_id) back("/parametres/tarifs", "Choisissez une catégorie et un élément du catalogue.");
  const { error } = await supabase.from("tariff_prices").upsert(
    { clinic_id: staff.clinic_id, category_id, kind, ref_id, label: label.slice(0, 200), price: Math.max(0, toInt(f.get("price"))) },
    { onConflict: "category_id,kind,ref_id" });
  back("/parametres/tarifs", error?.message);
}

export async function deleteTariffPrice(id: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("tariff_prices").delete().eq("id", id);
  back("/parametres/tarifs", error?.message);
}

export async function saveFreeCareScheme(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  if (!id) back("/parametres/tarifs", "Dispositif introuvable.");
  const age = str(f.get("age_limit"));
  const { error } = await supabase.from("free_care_schemes").update({
    payer_id: str(f.get("payer_id")), proof_label: str(f.get("proof_label")) ?? "Justificatif", active: f.get("active") !== "0",
    requires_referral: f.get("requires_referral") === "1", use_convention: f.get("use_convention") === "1",
    ...(age !== null ? { age_limit: Math.max(0, Math.min(120, toInt(age))) } : {}),
  }).eq("id", id);
  const payer = str(f.get("payer_id"));
  if (!error && payer) await supabase.rpc("payer_recompute_open", { p_payer: payer });
  back("/parametres/tarifs", error?.message);
}

/** Envoi immédiat du rapport DHIS2 d'un mois (même chemin que la tâche mensuelle). */
export async function sendDhis2Now(f: FormData) {
  const staff = await requireRole(["admin", "direction"]);
  const raw = String(f.get("semaine") ?? f.get("mois") ?? "");
  const w = /^(\d{4})-W(\d{2})$/.exec(raw);
  const period = w ? `${w[1]}W${Number(w[2])}` : /^\d{4}-\d{2}$/.test(raw) ? raw : null;
  if (!period) back("/parametres/interoperabilite", "Période invalide");
  const r = await sendDhis2(createServiceClient(), staff.clinic_id, period!, "manuel", staff.id);
  if (r.skipped) back("/parametres/interoperabilite", r.reason);
  revalidatePath("/parametres/interoperabilite");
  redirect(`/parametres/interoperabilite?envoi=${r.skipped ? "" : r.status}`);
}

// ---- convention d'un organisme : taux ou exclusion par type de prestation
export async function savePayerRules(payerId: string, f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const kinds = ["consultation", "acte", "examen", "medicament", "sejour", "service", "supplement"];
  const rows = kinds.flatMap((k) => {
    const mode = String(f.get(`mode_${k}`) ?? (k === "supplement" ? "exclu" : "general"));
    // suppléments de confort : exclus sans règle ; une règle explicite les fait couvrir
    if (k === "supplement" && mode === "exclu") return [];
    if (k === "supplement" && mode === "general") return [{ payer_id: payerId, clinic_id: staff.clinic_id, kind: k, covered: true, rate: null, updated_at: new Date().toISOString() }];
    if (mode === "general") return [];
    const rate = mode === "taux" ? Math.max(0, Math.min(100, toInt(f.get(`rate_${k}`), -1))) : null;
    if (mode === "taux" && (rate === null || rate < 0 || String(f.get(`rate_${k}`) ?? "").trim() === "")) return [];
    return [{ payer_id: payerId, clinic_id: staff.clinic_id, kind: k, covered: mode !== "exclu", rate, updated_at: new Date().toISOString() }];
  });
  const del = await supabase.from("payer_rules").delete().eq("payer_id", payerId);
  if (del.error) back(`/parametres/payeurs/${payerId}`, del.error.message);
  if (rows.length) {
    const { error } = await supabase.from("payer_rules").insert(rows);
    if (error) back(`/parametres/payeurs/${payerId}`, error.message);
  }
  const { data: n } = await supabase.rpc("payer_recompute_open", { p_payer: payerId });
  revalidatePath(`/parametres/payeurs/${payerId}`);
  redirect(`/parametres/payeurs/${payerId}?ok=${n ?? 0}`);
}

// ---- entreprises conventionnées : fiche, bordereau mensuel, espace employeur
export async function savePayerProfile(payerId: string, f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("payers").update({
    billing_cycle: f.get("billing_cycle") === "mensuel" ? "mensuel" : "fil_eau", contact_name: str(f.get("contact_name")), contact_phone: str(f.get("contact_phone")),
    contact_email: str(f.get("contact_email")), ninea: str(f.get("ninea")), address: str(f.get("address")),
  }).eq("id", payerId);
  redirect(`/parametres/payeurs/${payerId}?${error ? `erreur=${encodeURIComponent(error.message.includes("email") ? "Adresse e-mail invalide" : error.message)}` : "fiche=1"}`);
}

export async function createPayerLink(payerId: string, f: FormData) {
  await requireRole(["admin", "comptable"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("payer_portal_create", { p_payer: payerId, p_label: str(f.get("label")) ?? "Responsable RH", p_days: toInt(f.get("days"), 90) });
  if (error) redirect(`/parametres/payeurs/${payerId}?erreur=${encodeURIComponent(error.message)}`);
  // le lien n'est affiché qu'une fois : il transite par un cookie de courte durée, jamais par l'adresse
  (await cookies()).set("payer_link", String(data), { httpOnly: true, sameSite: "strict", secure: true, maxAge: 120, path: `/parametres/payeurs/${payerId}` });
  redirect(`/parametres/payeurs/${payerId}?lien=1`);
}

export async function revokePayerLink(payerId: string, linkId: string) {
  await requireRole(["admin", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("payer_portal_revoke", { p_link: linkId });
  redirect(`/parametres/payeurs/${payerId}?${error ? `erreur=${encodeURIComponent(error.message)}` : "revoque=1"}`);
}

export async function runMonthlyBatches(payerId: string) {
  const staff = await requireRole(["admin", "comptable"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("monthly_batches", { p_clinic: staff.clinic_id });
  redirect(`/parametres/payeurs/${payerId}?${error ? `erreur=${encodeURIComponent(error.message)}` : `bordereaux=${data ?? 0}`}`);
}
