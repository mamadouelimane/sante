// Établissement de démonstration : hôpital fictif avec trois mois d'activité. Toutes les données sont fictives.
import { createClient } from "@supabase/supabase-js";
import { seedDemoTeams } from "./demo-teams.mjs";

let URL = "", ANON = "", PASSWORD = "";

const NAME = "Hôpital de démonstration Gravity Santé";
const DOMAIN = "gravity-sante.sn";
let db;

// ---------------------------------------------------------------- outils
let seed = 20261117;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const chance = (p) => rnd() < p;
const iso = (d) => d.toISOString();
const day = (d) => d.toISOString().slice(0, 10);
const at = (d, h, m = 0) => { const x = new Date(d); x.setUTCHours(h, m, 0, 0); return x; };
const addDays = (d, n) => new Date(d.getTime() + n * 86_400_000);
async function q(promise, what) {
  const { data, error } = await promise;
  if (error) throw new Error(`${what} : ${error.message}`);
  return data;
}
async function insertMany(table, rows, select = "id", size = 300) {
  const out = [];
  const clean = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined)));
  for (let i = 0; i < clean.length; i += size) out.push(...(await q(db.from(table).insert(clean.slice(i, i + size), { defaultToNull: false }).select(select), `insertion ${table}`)));
  return out;
}
async function selectIn(table, cols, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 150) out.push(...(await q(db.from(table).select(cols).in("id", ids.slice(i, i + 150)), `lecture ${table}`)));
  return out;
}
async function as(role) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  await q(c.auth.signInWithPassword({ email: emailOf(role), password: PASSWORD }), `connexion ${role}`);
  return c;
}
let log = (m) => console.log(`• ${m}`);
/** Le compte principal (administrateur) a l'identifiant court ; il change de rôle depuis le menu. */
const emailOf = (key) => (key === "admin" ? `demo@${DOMAIN}` : `demo.${key}@${DOMAIN}`);

// ---------------------------------------------------------------- données de référence fictives
const F = ["Aminata", "Fatou", "Awa", "Khady", "Mariama", "Aïssatou", "Ndeye", "Coumba", "Seynabou", "Rokhaya", "Astou", "Dieynaba", "Binta", "Yacine", "Penda", "Adji", "Sokhna", "Maimouna", "Oumy", "Ramatoulaye"];
const M = ["Moussa", "Ousmane", "Mamadou", "Ibrahima", "Cheikh", "Adama", "Abdoulaye", "Babacar", "Modou", "Alioune", "Pape", "Serigne", "Lamine", "Souleymane", "Malick", "Assane", "El Hadji", "Omar", "Boubacar", "Saliou"];
const L = ["Diop", "Ndiaye", "Fall", "Sow", "Ba", "Diallo", "Gueye", "Faye", "Sarr", "Mbaye", "Seck", "Cissé", "Kane", "Thiam", "Niang", "Diouf", "Sy", "Ndao", "Camara", "Badji", "Diatta", "Sène", "Touré", "Wade", "Dieng", "Mbengue", "Lo", "Sall"];
const Q = ["Médina", "Grand Yoff", "Parcelles Assainies", "Pikine", "Guédiawaye", "Rufisque", "Mermoz", "Ouakam", "HLM", "Liberté 6", "Yoff", "Thiaroye", "Keur Massar", "Fass", "Colobane"];
const phone = () => `${pick(["77", "78", "76", "70"])} ${int(100, 999)} ${String(int(0, 99)).padStart(2, "0")} ${String(int(0, 99)).padStart(2, "0")}`;
const ACCOUNTS = [
  ["admin", "Administrateur Démo", "admin", null], ["direction", "Dr Aïda Ndiaye (directrice)", "direction", null],
  ["medecin1", "Dr Mamadou Diallo", "medecin", "MI"], ["medecin2", "Dr Fatou Sarr", "medecin", "PED"], ["medecin3", "Dr Cheikh Fall", "medecin", "CGD"],
  ["infirmier", "Awa Gueye (infirmière)", "infirmier", "MI"], ["accueil", "Khady Sow (accueil)", "accueil", null], ["caisse", "Babacar Seck (caisse)", "caisse", null],
  ["labo", "Ousmane Kane (laboratoire)", "labo", "LAB"], ["pharmacie", "Dr Mariama Ba (pharmacienne)", "pharmacie", "PHA"], ["imagerie", "Lamine Thiam (imagerie)", "imagerie", "IMG"],
  ["technique", "Modou Niang (biomédical)", "technique", null], ["comptable", "Seynabou Diouf (comptable)", "comptable", null], ["rh", "Rokhaya Mbaye (RH)", "rh", null],
  ["achats", "Alioune Camara (achats)", "achats", null], ["qualite", "Dr Astou Cissé (qualité)", "qualite", null],
];

// ---------------------------------------------------------------- réinitialisation
async function reset() {
  const clinics = await q(db.from("clinics").select("id").eq("name", NAME), "recherche");
  for (const c of clinics) {
    const profs = await q(db.from("profiles").select("id").eq("clinic_id", c.id), "comptes");
    const { error } = await db.from("clinics").delete().eq("id", c.id);
    if (error) throw new Error(`Suppression impossible par l'API (${error.message}). Exécutez scripts/supprimer-etablissement-demo.sql dans l'éditeur SQL.`);
    for (const p of profs) await db.auth.admin.deleteUser(p.id);
  }
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data?.users ?? []) if ((u.email?.startsWith("demo.") || u.email?.startsWith("demo@")) && u.email.endsWith(`@${DOMAIN}`)) await db.auth.admin.deleteUser(u.id);
  log(`établissement de démonstration supprimé (${clinics.length})`);
}

/**
 * Crée l'établissement de démonstration. Utilisé par scripts/etablissement-demo.mjs (poste de travail)
 * et par /api/demo/creation (serveur, sur jeton à usage unique).
 */
export async function seedDemo(opts) {
  URL = opts.url; ANON = opts.anon; PASSWORD = opts.password ?? "";
  if (!URL || !opts.service || !ANON) throw new Error("Adresse et clés Supabase requises.");
  if (PASSWORD.length < 10 || !/[a-zA-Z]/.test(PASSWORD) || !/\d/.test(PASSWORD)) throw new Error("Mot de passe : 10 caractères au moins, avec lettres et chiffres.");
  db = createClient(URL, opts.service, { auth: { persistSession: false } });
  if (opts.log) log = opts.log;
  seed = 20261117;
  if (opts.reset) await reset();
  if ((await q(db.from("clinics").select("id").eq("name", NAME), "recherche")).length) throw new Error("L'établissement de démonstration existe déjà.");
  const today = new Date(); today.setUTCHours(12, 0, 0, 0);
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 2, 1, 12));
  const ym = (d) => day(d).slice(0, 7);
  const months = [ym(start), ym(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))), ym(today)];

  // ------------------------------------------------ établissement, comptes, référentiels
  const clinic = (await q(db.from("clinics").insert({ name: NAME, phone: "33 800 00 00", email: `contact@${DOMAIN}`, address: "Avenue Cheikh Anta Diop, Dakar (adresse fictive)", require_icd: true, is_demo: true, idle_minutes: 120 }).select("id").single(), "établissement")).id;
  for (const fn of ["seed_clinic_reference", "seed_drug_catalog", "seed_theatres", "seed_imaging_catalog", "seed_hospital_departments", "seed_chart_of_accounts"]) await q(db.rpc(fn, { p_clinic: clinic }), fn);
  await q(db.from("payroll_settings").upsert({ clinic_id: clinic }), "paramètres de paie");
  await q(db.from("purchase_settings").upsert({ clinic_id: clinic }), "paramètres d'achat");
  const deps = await q(db.from("departments").select("id, code, consultation_price").eq("clinic_id", clinic), "services");
  const dep = Object.fromEntries(deps.map((d) => [d.code, d]));
  const users = {};
  for (const [key, name, role, code] of ACCOUNTS) {
    const email = emailOf(key);
    const { data, error } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
    if (error) throw new Error(`compte ${email} : ${error.message}`);
    users[key] = data.user.id;
    await q(db.from("profiles").insert({ id: data.user.id, clinic_id: clinic, full_name: name, email, phone: phone(), role, department_id: code ? dep[code]?.id ?? null : null, consultation_fee: role === "medecin" ? 10000 : 0 }), `profil ${key}`);
  }
  log(`établissement et ${ACCOUNTS.length} comptes créés`);

  // ------------------------------------------------ patients
  const payers = await q(db.from("payers").select("id, name, kind, rate").eq("clinic_id", clinic), "organismes");
  const ipm = payers.find((p) => p.kind === "ipm") ?? payers[0];
  const patients = await insertMany("patients", Array.from({ length: 2600 }, (_, i) => {
    const sex = chance(0.52) ? "F" : "M";
    const created = addDays(start, Math.floor((i / 2600) * ((today - start) / 86_400_000)));
    const child = chance(0.22);
    const birth = new Date(Date.UTC(today.getUTCFullYear() - (child ? int(0, 14) : int(16, 85)), int(0, 11), int(1, 28)));
    const covered = !child && chance(0.18);
    return { clinic_id: clinic, first_name: pick(sex === "F" ? F : M), last_name: pick(L), sex, birth_date: day(birth), phone: phone(), address: `${pick(Q)}, Dakar`,
      created_at: iso(at(created, int(8, 17))), payer_id: covered ? ipm?.id ?? null : null, coverage_rate: covered ? ipm?.rate ?? 80 : null,
      blood_group: chance(0.5) ? pick(["O+", "A+", "B+", "AB+", "O-"]) : null, allergies: chance(0.08) ? ["pénicilline"] : [] };
  }), "id, created_at, payer_id, coverage_rate, birth_date, sex");
  log(`${patients.length} patients`);

  // ------------------------------------------------ ordonnances types et règles de prescription par diagnostic
  const cat = await q(db.from("drugs").select("id, dci, form").eq("clinic_id", clinic).eq("active", true), "catalogue");
  const D = (dci, form) => cat.find((x) => x.dci === dci && (!form || x.form === form))?.id;
  // [dci, forme, dose, fréquence, durée, quantité, indication (antibiotique)]
  const RL = (dci, form, dose, frequency, duration, quantity, indication = "") => ({ drugId: D(dci, form), dose, route: form === "injectable" ? "intraveineuse" : form === "aérosol" ? "inhalée" : "orale", frequency, duration, quantity, instructions: "", indication });
  const RX = {
    palu: () => [RL("Artéméther + luméfantrine", "comprimé", "4 comprimés", "2 fois par jour", 3, 1), RL("Paracétamol", "comprimé", "2 comprimés", "si douleur ou fièvre", 3, 12)],
    fievre: () => [RL("Paracétamol", "comprimé", "2 comprimés", "3 fois par jour", 3, 18)],
    pneumo: () => chance(0.12) ? [RL("Ceftriaxone", "injectable", "1 g", "1 fois par jour", 5, 5, "Pneumopathie sévère"), RL("Paracétamol", "comprimé", "2 comprimés", "3 fois par jour", 3, 18)]
      : [chance(0.25) ? RL("Amoxicilline + acide clavulanique", "comprimé", "1 comprimé", "2 fois par jour", 7, 14, "Pneumopathie communautaire") : RL("Amoxicilline", "gélule", "2 gélules", "3 fois par jour", 7, 42, "Pneumopathie communautaire"),
        RL("Paracétamol", "comprimé", "2 comprimés", "3 fois par jour", 3, 18)],
    ira: () => chance(0.28) ? [RL("Amoxicilline", "gélule", "2 gélules", "2 fois par jour", 6, 24, "Angine bactérienne"), RL("Paracétamol", "comprimé", "2 comprimés", "3 fois par jour", 3, 18)]
      : [RL("Paracétamol", "comprimé", "2 comprimés", "3 fois par jour", 3, 18)],
    abdo: () => chance(0.2) ? [RL("Oméprazole", "gélule", "1 gélule", "1 fois par jour", 14, 14), RL("Métronidazole", "comprimé", "2 comprimés", "3 fois par jour", 7, 42, "Amibiase intestinale")] : [RL("Oméprazole", "gélule", "1 gélule", "1 fois par jour", 14, 14)],
    cephalee: () => [RL("Paracétamol", "comprimé", "2 comprimés", "si douleur ou fièvre", 5, 16)],
    hta: () => chance(0.5) ? [RL("Amlodipine", "comprimé", "1 comprimé", "1 fois par jour", 30, 30), RL("Captopril", "comprimé", "1 comprimé", "2 fois par jour", 30, 60)] : [RL("Amlodipine", "comprimé", "1 comprimé", "1 fois par jour", 30, 30)],
    diabete: () => chance(0.3) ? [RL("Metformine", "comprimé", "2 comprimés", "2 fois par jour", 30, 120), RL("Glibenclamide", "comprimé", "1 comprimé", "1 fois par jour", 30, 30)] : [RL("Metformine", "comprimé", "2 comprimés", "2 fois par jour", 30, 120)],
    diarrhee: () => chance(0.3) ? [RL("Sels de réhydratation orale", "sachet", "1 sachet", "après chaque selle", 3, 6), RL("Ciprofloxacine", "comprimé", "1 comprimé", "2 fois par jour", 3, 6, "Diarrhée glairo-sanglante")]
      : [RL("Sels de réhydratation orale", "sachet", "1 sachet", "après chaque selle", 3, 6), RL("Zinc", "comprimé", "1 comprimé", "1 fois par jour", 10, 10)],
    peau: () => chance(0.15) ? [RL("Cotrimoxazole", "comprimé", "1 comprimé", "2 fois par jour", 7, 14, "Infection cutanée")] : [],
    controle: () => chance(0.2) ? [RL("Fer + acide folique", "comprimé", "1 comprimé", "1 fois par jour", 30, 30)] : [],
  };
  const RX_OF = { B54: "palu", "R50.9": "fievre", "J18.9": "pneumo", "J06.9": "ira", "R10.4": "abdo", R51: "cephalee", I10: "hta", E11: "diabete", A09: "diarrhee", "L30.9": "peau", "Z00.0": "controle" };
  const TEMPLATES = [
    ["Paludisme simple de l'adulte", "TDR positif, sans signe de gravité", RX.palu()],
    ["Pneumopathie communautaire de l'adulte", "Sans critère d'hospitalisation", [RL("Amoxicilline", "gélule", "2 gélules", "3 fois par jour", 7, 42, "Pneumopathie communautaire"), RL("Paracétamol", "comprimé", "2 comprimés", "3 fois par jour", 3, 18)]],
    ["Diarrhée aiguë de l'enfant", "SRO et zinc pendant 10 jours", [RL("Sels de réhydratation orale", "sachet", "1 sachet", "après chaque selle", 3, 6), RL("Zinc", "comprimé", "1 comprimé", "1 fois par jour", 10, 10)]],
    ["Hypertension artérielle débutante", "Contrôle tensionnel à un mois", [RL("Amlodipine", "comprimé", "1 comprimé", "1 fois par jour", 30, 30)]],
    ["Infection urinaire simple de la femme", "Sans fièvre ni grossesse", [RL("Cotrimoxazole", "comprimé", "1 comprimé", "2 fois par jour", 3, 6, "Infection urinaire")]],
  ];
  await q(db.from("prescription_templates").insert(TEMPLATES.map(([name, description, lines], k) => ({ clinic_id: clinic, name, description, lines: lines.filter((l) => l.drugId),
    shared: true, created_by: users[k % 2 ? "medecin2" : "medecin1"] }))), "ordonnances types");
  let nRx = 0;

  // ------------------------------------------------ consultations, factures, encaissements
  const doctors = [["medecin1", "MI"], ["medecin2", "PED"], ["medecin3", "CGD"]];
  let nVisits = 0, nInv = 0;
  for (let d = new Date(start); d <= today; d = addDays(d, 1)) {
    if (d.getUTCDay() === 0) continue;
    const pool = patients.filter((p) => new Date(p.created_at) <= at(d, 23));
    if (!pool.length) continue;
    const n = d.getUTCDay() === 6 ? int(12, 20) : int(30, 45);
    const visits = [], meta = [];
    for (let k = 0; k < n; k++) {
      const p = pick(pool); const [doc, code] = pick(doctors);
      const isToday = day(d) === day(today);
      const h = int(8, 17);
      visits.push({ clinic_id: clinic, patient_id: p.id, doctor_id: users[doc], visit_date: day(d), status: isToday && k > n - 4 ? "attente" : "terminee",
        reason: pick(["Fièvre", "Toux", "Douleurs abdominales", "Céphalées", "Contrôle de tension", "Suivi diabète", "Douleur thoracique", "Diarrhée", "Éruption cutanée", "Visite de contrôle"]),
        started_at: iso(at(d, h, int(0, 50))), ended_at: iso(at(d, h, 59)), created_at: iso(at(d, h)) });
      meta.push({ p, code, h });
    }
    const vs = await insertMany("opd_visits", visits, "id, status");
    nVisits += vs.length;
    // diagnostic principal CIM-10 de chaque consultation terminée (alimente la morbidité et la surveillance)
    const DX = { "Fièvre": () => (chance(0.12) ? ["B54", "Paludisme, sans précision"] : ["R50.9", "Fièvre, sans précision"]), "Toux": () => (chance(0.3) ? ["J18.9", "Pneumopathie, sans précision"] : ["J06.9", "Infection aiguë des voies respiratoires supérieures"]),
      "Douleurs abdominales": () => ["R10.4", "Douleurs abdominales, autres et non précisées"], "Céphalées": () => ["R51", "Céphalée"], "Contrôle de tension": () => ["I10", "Hypertension essentielle"],
      "Suivi diabète": () => ["E11", "Diabète de type 2"], "Douleur thoracique": () => ["I20.9", "Angine de poitrine, sans précision"], "Diarrhée": () => ["A09", "Diarrhée et gastro-entérite d'origine présumée infectieuse"],
      "Éruption cutanée": () => ["L30.9", "Dermite, sans précision"], "Visite de contrôle": () => ["Z00.0", "Examen médical général"] };
    const dx = vs.map((v, i) => [v, visits[i]]).filter(([v]) => v.status === "terminee").map(([v, x]) => { const [code, label] = DX[x.reason](); return { clinic_id: clinic, patient_id: x.patient_id, visit_id: v.id, code, label, rank: "principal", onset_date: x.visit_date, recorded_by: x.doctor_id, chronic: ["I10", "E11"].includes(code), created_at: x.ended_at }; });
    if (dx.length) await insertMany("diagnoses", dx, "id");
    // ordonnances de sortie de consultation, délivrées pour la plupart à la pharmacie de l'hôpital
    const rxRows = [], rxLines = [];
    const adult = new Map(meta.map((m) => [m.p.id, m.p.birth_date <= day(addDays(d, -15 * 365))]));
    for (const x of dx) {
      // posologies adultes : pas d'ordonnance générée pour les enfants
      if (!adult.get(x.patient_id)) continue;
      const lines = (RX[RX_OF[x.code]]?.() ?? []).filter((l) => l.drugId);
      if (!lines.length) continue;
      const delivered = !(x.created_at > iso(addDays(today, -1))) && chance(0.82);
      rxRows.push({ clinic_id: clinic, patient_id: x.patient_id, prescriber_id: x.recorded_by, visit_id: x.visit_id, status: delivered ? "dispensee" : "a_dispenser", created_at: x.created_at });
      // 4 % des antibiotiques saisis avant l'obligation n'ont pas d'indication
      rxLines.push(lines.map((l) => ({ drug_id: l.drugId, dose: l.dose, route: l.route, frequency: l.frequency, duration_days: l.duration, quantity: l.quantity,
        indication: l.indication && chance(0.96) ? l.indication : null, dispensed: delivered ? l.quantity : 0, created_at: x.created_at })));
    }
    if (rxRows.length) {
      const rxs = await insertMany("prescriptions", rxRows, "id");
      await insertMany("prescription_items", rxs.flatMap((r, k) => rxLines[k].map((l) => ({ ...l, clinic_id: clinic, prescription_id: r.id }))), "id");
      nRx += rxs.length;
    }
    const invs = [], items = [];
    vs.forEach((v, i) => { if (v.status === "terminee") invs.push({ i, row: { clinic_id: clinic, patient_id: meta[i].p.id, visit_id: v.id, issued_at: iso(at(d, meta[i].h, 55)),
      payer_id: meta[i].p.payer_id, coverage_rate: meta[i].p.coverage_rate } }); });
    if (!invs.length) continue;
    const ins = await insertMany("invoices", invs.map((x) => x.row), "id");
    ins.forEach((inv, j) => {
      const m = meta[invs[j].i];
      items.push({ invoice_id: inv.id, clinic_id: clinic, kind: "consultation", label: "Consultation", quantity: 1, unit_price: dep[m.code]?.consultation_price || 10000 });
      if (chance(0.35)) items.push({ invoice_id: inv.id, clinic_id: clinic, kind: "medicament", label: pick(["Paracétamol 500 mg", "Amoxicilline 500 mg", "Artéméther-luméfantrine", "SRO", "Métronidazole 250 mg"]), quantity: int(1, 3), unit_price: pick([500, 1500, 2500, 3000]) });
    });
    await insertMany("invoice_items", items, "id");
    const totals = await selectIn("invoices", "id, total, payer_amount", ins.map((x) => x.id));
    const pays = [];
    for (const t of totals) {
      const due = t.total - t.payer_amount;
      if (due <= 0 || chance(0.06)) continue;
      const m = invs[ins.findIndex((x) => x.id === t.id)];
      pays.push({ invoice_id: t.id, clinic_id: clinic, amount: chance(0.08) ? Math.round(due / 2) : due, method: pick(["especes", "especes", "especes", "wave", "wave", "orange_money"]),
        received_by: users.caisse, paid_at: m.row.issued_at });
    }
    if (pays.length) await insertMany("payments", pays, "id");
    nInv += ins.length;
  }
  log(`${nVisits} consultations, ${nInv} factures, ${nRx} ordonnances (${TEMPLATES.length} ordonnances types)`);

  // ------------------------------------------------ urgences et hospitalisations
  // Établissement de taille régionale : on garde 10 unités ouvertes (environ 100 lits), les autres sont fermées.
  const KEEP = ["Médecine interne", "Maladies infectieuses (isolement)", "Pédiatrie", "Néonatologie", "Chirurgie générale", "Orthopédie-traumatologie", "Maternité", "Suites de couches", "Réanimation", "Urgences — observation"];
  const allWards = await q(db.from("wards").select("id, name, kind, daily_rate").eq("clinic_id", clinic), "unités");
  const closed = allWards.filter((w) => !KEEP.includes(w.name)).map((w) => w.id);
  await q(db.from("wards").update({ active: false }).in("id", closed), "fermeture d'unités");
  await q(db.from("beds").update({ status: "bloque" }).in("ward_id", closed), "lits fermés");
  const wards = allWards.filter((w) => KEEP.includes(w.name) && w.kind !== "urgences");
  const icd = (await q(db.from("icd10").select("code").in("code", ["B54", "B50.9", "J18.9", "I10", "E11.9", "A09", "N39.0", "K35.8", "O80", "D57.0", "D50.9", "S72.0", "P07.3", "A41.9"]), "CIM-10")).map((x) => x.code);
  const nDays = Math.floor((today - start) / 86_400_000);
  const er = [];
  // constantes de tri plausibles selon la gravité, NEWS2 et Glasgow calculés comme dans l'application
  const erVitals = (tri) => {
    const g = tri <= 2, light = tri >= 4;
    if (tri === 2) {
      const v2 = { sys: int(98, 118), dia: int(55, 75), hr: int(92, 118), rr: int(19, 23), spo2: int(93, 97), temp: Math.round((37.2 + Math.random() * 1.6) * 10) / 10 };
      return withScores(v2, 15);
    }
    const v = { sys: g ? int(75, 105) : light ? int(112, 145) : int(105, 150), dia: g ? int(40, 65) : int(60, 95), hr: g ? int(105, 140) : light ? int(62, 90) : int(65, 105),
      rr: g ? int(22, 32) : light ? int(12, 20) : int(14, 21), spo2: g ? int(84, 94) : int(95, 100),
      temp: Math.round((g ? 36 + Math.random() * 4 : light ? 36.2 + Math.random() * 1.7 : 36.4 + Math.random() * 2.2) * 10) / 10 };
    return withScores(v, tri === 1 && chance(0.5) ? int(6, 12) : 15);
  };
  const withScores = (v, gcs) => {
    if (gcs < 15) v.gcs = gcs;
    v.avpu = gcs <= 8 ? "U" : gcs < 15 ? "V" : "A";
    const sc = (x, cuts) => cuts.find(([lim]) => x <= lim)[1];
    const news = sc(v.rr, [[8, 3], [11, 1], [20, 0], [24, 2], [99, 3]]) + sc(v.spo2, [[91, 3], [93, 2], [95, 1], [100, 0]]) + sc(v.sys, [[90, 3], [100, 2], [110, 1], [219, 0], [999, 3]])
      + sc(v.hr, [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2], [999, 3]]) + (v.avpu === "A" ? 0 : 3) + sc(v.temp, [[35, 3], [36, 1], [38, 0], [39, 1], [99, 2]]);
    return { vitals: v, news2: news, gcs, suggested_triage: gcs <= 8 || news >= 7 ? 1 : gcs <= 12 || news >= 5 ? 2 : news >= 1 ? 3 : null };
  };
  // NEWS2 n'est validé que chez l'adulte : chez l'enfant, seule la conscience guide la suggestion de tri
  const erFor = (tri, p) => {
    const r = erVitals(tri);
    if (p.birth_date > day(addDays(today, -16 * 365))) { r.news2 = null; r.suggested_triage = r.gcs <= 8 ? 1 : r.gcs <= 12 ? 2 : null; }
    return r;
  };
  for (let i = 0; i < 520; i++) {
    const t = at(addDays(start, int(0, nDays)), int(0, 23), int(0, 59)), tri = pick([1, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5]);
    if (t > addDays(new Date(), 0) || t.getTime() > Date.now() - 3 * 3600000) continue;
    const ep = pick(patients);
    er.push({ clinic_id: clinic, patient_id: ep.id, arrived_at: iso(t), triage: tri, complaint: pick(["Détresse respiratoire", "Traumatisme", "Fièvre élevée", "Douleur abdominale aiguë", "Malaise", "Crise convulsive", "Accident de la circulation", "Crise vaso-occlusive"]),
      status: "sorti", orientation: tri <= 2 ? pick(["hospitalisation", "hospitalisation", "hospitalisation", "transfert"]) : chance(0.03) ? "parti_sans_soins" : "domicile",
      seen_at: iso(new Date(t.getTime() + (tri <= 2 ? int(2, 15) : int(15, 90)) * 60000)), left_at: iso(new Date(t.getTime() + int(90, 480) * 60000)), ...erFor(tri, ep) });
  }
  // quelques patients présents aux urgences au moment de la démonstration (tableau mural)
  const ACTIVE = [[1, "en_soins", "Détresse respiratoire", "Déchocage"], [2, "en_soins", "Accident de la circulation", "Box 1"], [2, "observation", "Crise vaso-occlusive", "Box 3"],
    [3, "attente", "Fièvre élevée", null], [3, "attente", "Douleur abdominale aiguë", null], [4, "attente", "Traumatisme", null], [5, "attente", "Malaise", null]];
  const activeIds = new Set();
  ACTIVE.forEach(([tri, status, complaint, box], k) => {
    let p = pick(patients);
    while (activeIds.has(p.id)) p = pick(patients);
    activeIds.add(p.id);
    const t = new Date(Date.now() - int(10, 150) * 60000);
    const sc = erFor(tri, p);
    // un sous-tri à montrer : patient classé N4 dont les constantes sont inquiétantes
    if (k === 5) Object.assign(sc, erFor(2, p));
    er.push({ clinic_id: clinic, patient_id: p.id, arrived_at: iso(t), triage: tri, complaint, status, box,
      seen_at: status === "attente" ? null : iso(new Date(t.getTime() + int(1, 8) * 60000)), ...sc });
  });
  await insertMany("er_visits", er, "id");
  const REASONS = { medecine: ["Paludisme grave", "Pneumopathie", "Décompensation diabétique", "Crise hypertensive", "Anémie sévère", "Sepsis"], pediatrie: ["Paludisme grave de l'enfant", "Déshydratation sévère", "Crise vaso-occlusive", "Prématurité", "Pneumopathie"],
    chirurgie: ["Appendicite aiguë", "Occlusion intestinale", "Fracture du col du fémur", "Hernie étranglée", "Polytraumatisme"], maternite: ["Accouchement", "Accouchement", "Pré-éclampsie", "Césarienne programmée"], reanimation: ["Choc septique", "Détresse respiratoire", "Coma"] };
  const beds = await q(db.from("beds").select("id, ward_id").eq("clinic_id", clinic).eq("status", "libre"), "lits");
  const free = {}; beds.forEach((b) => (free[b.ward_id] ??= []).push(b.id));
  const adm = [], inBed = new Set();
  for (let d = 0; d <= nDays; d++) for (let k = int(9, 13); k > 0; k--) {
    const w = pick(wards), a0 = at(addDays(start, d), int(7, 21), int(0, 59));
    if (a0.getTime() > Date.now()) continue;
    const los = w.kind === "reanimation" ? int(2, 12) : w.kind === "maternite" ? int(1, 4) : int(2, 10), end = addDays(a0, los + rnd() * 0.5);
    const out = end.getTime() < Date.now();
    const a = { clinic_id: clinic, patient_id: pick(patients).id, ward_id: w.id, doctor_id: users[pick(doctors)[0]], source: pick(["urgences", "urgences", "consultation", "programmee"]),
      reason: pick(REASONS[w.kind] ?? REASONS.medecine), admitted_at: iso(a0), created_at: iso(a0), status: "en_cours" };
    if (!out) { if (inBed.has(a.patient_id)) continue; const b = free[w.id]?.pop(); if (!b) continue; a.bed_id = b; inBed.add(a.patient_id); }
    else Object.assign(a, { discharged_at: iso(end), status: adm.length % (w.kind === "reanimation" ? 7 : 45) === 3 ? "decede" : adm.length % 31 === 5 ? "transfere" : "sortie", icd_code: pick(icd) });
    adm.push(a);
  }
  const admRows = await insertMany("admissions", adm, "id, patient_id, ward_id, admitted_at, discharged_at, status");
  const outs = admRows.filter((a) => a.status !== "en_cours");
  const stayInv = await insertMany("invoices", outs.map((a) => ({ clinic_id: clinic, patient_id: a.patient_id, admission_id: a.id, issued_at: a.discharged_at })), "id");
  await insertMany("invoice_items", stayInv.flatMap((inv, j) => {
    const a = outs[j], w = wards.find((x) => x.id === a.ward_id);
    const rows = [{ invoice_id: inv.id, clinic_id: clinic, kind: "sejour", label: `Séjour ${w?.name ?? ""}`, quantity: Math.max(1, Math.round((new Date(a.discharged_at) - new Date(a.admitted_at)) / 86_400_000)), unit_price: w?.daily_rate || 15000 }];
    rows.push({ invoice_id: inv.id, clinic_id: clinic, kind: "medicament", label: "Médicaments et consommables du séjour", quantity: 1, unit_price: int(8, 60) * 1000 });
    return rows;
  }), "id");
  const stayTot = await selectIn("invoices", "id, total, payer_amount, issued_at", stayInv.map((x) => x.id));
  await insertMany("payments", stayTot.filter(() => chance(0.88)).map((t) => ({ invoice_id: t.id, clinic_id: clinic, amount: t.total - t.payer_amount, method: pick(["especes", "wave", "wave", "orange_money", "carte"]), received_by: users.caisse, paid_at: t.issued_at })).filter((p) => p.amount > 0), "id");
  log(`${er.length} passages aux urgences, ${admRows.length} hospitalisations (${admRows.length - outs.length} en cours)`);

  // ------------------------------------------------ bloc opératoire, imagerie, maternité
  const theatres = await q(db.from("theatres").select("id").eq("clinic_id", clinic).limit(3), "salles");
  const surg = [];
  const PROC = [["Appendicectomie", "generale", 60], ["Cure de hernie inguinale", "rachianesthesie", 50], ["Césarienne", "rachianesthesie", 45], ["Ostéosynthèse du fémur", "generale", 120], ["Cholécystectomie", "generale", 90], ["Laparotomie exploratrice", "generale", 120]];
  for (let d = 0; d < nDays; d++) { const day0 = addDays(start, d); if (day0.getUTCDay() === 0) continue; let h = 8;
    for (let k = int(2, 4); k > 0; k--) { const [procedure, anesthesia, dur] = pick(PROC); const s0 = at(day0, h, 0); h += Math.ceil(dur / 60) + 1;
      surg.push({ clinic_id: clinic, patient_id: pick(patients).id, theatre_id: pick(theatres).id, surgeon_id: users.medecin3, anesthetist: "Dr Ibrahima Sy", procedure, urgency: chance(0.3) ? "urgente" : "programmee", scheduled_at: iso(s0), duration_min: dur, anesthesia, asa: int(1, 3), status: "terminee",
        started_at: iso(s0), ended_at: iso(new Date(s0.getTime() + dur * 60000)), report: `${procedure} réalisée sans incident. Suites simples attendues.`, checklist: { sign_in: { done: true }, time_out: { done: true }, sign_out: { done: true } } }); } }
  await insertMany("surgeries", surg, "id");
  const imgCat = await q(db.from("imaging_exams").select("id, name, modality, price").eq("clinic_id", clinic).eq("active", true).limit(30), "catalogue imagerie");
  const pmap = Object.fromEntries(patients.map((p) => [p.id, p]));
  const img = [];
  for (let i = 0; i < 620 && imgCat.length; i++) { const e = pick(imgCat), p = pick(patients), t = at(addDays(start, int(0, nDays - 1)), int(8, 16), int(0, 59));
    const sex = pmap[p.id].sex;
    img.push({ clinic_id: clinic, patient_id: p.id, exam_id: e.id, exam_name: e.name, modality: e.modality, price: e.price, urgency: chance(0.2) ? "urgente" : "normale", clinical_info: "Bilan demandé par le médecin traitant, contexte clinique précisé dans le dossier.",
      pregnancy: sex === "F" ? "non" : "na", status: "validee", performed_at: iso(t), validated_at: iso(new Date(t.getTime() + int(1, 5) * 3600000)), validated_by: users.imagerie, performed_by: users.imagerie, requested_by: users[pick(doctors)[0]],
      findings: "Examen réalisé dans de bonnes conditions techniques.", conclusion: chance(0.75) ? "Examen sans anomalie significative." : "Anomalie décrite, à corréler à la clinique.", created_at: iso(t) }); }
  await insertMany("imaging_orders", img, "id");
  const mothers = patients.filter((p) => pmap[p.id].sex === "F" && p.birth_date < day(addDays(today, -18 * 365)) && p.birth_date > day(addDays(today, -42 * 365)));
  const preg = [];
  for (let i = 0; i < Math.min(160, mothers.length); i++) { const t = at(addDays(start, int(0, nDays - 1)), int(0, 23)); preg.push({ clinic_id: clinic, patient_id: mothers[i].id, lmp: day(addDays(t, -int(266, 285))), edd: day(addDays(t, int(-7, 7))), gravida: int(1, 6), para: 0, status: "en_cours", delivered: t }); }
  const pr = await insertMany("pregnancies", preg.map(({ delivered, ...x }) => x), "id");
  const dl = await insertMany("deliveries", pr.map((x, i) => ({ clinic_id: clinic, pregnancy_id: x.id, delivered_at: iso(preg[i].delivered), ga_weeks: int(35, 41), mode: pick(["voie_basse", "voie_basse", "voie_basse", "voie_basse", "cesarienne", "ventouse_forceps"]), amtsl: true, blood_loss_ml: int(150, 600), attendant_id: users.medecin3 })), "id");
  await insertMany("newborns", dl.map((x) => ({ clinic_id: clinic, delivery_id: x.id, rank: 1, sex: pick(["F", "M"]), alive: chance(0.985), weight_g: int(2300, 4100), apgar1: int(6, 10), apgar5: int(8, 10), breastfed_1h: chance(0.8), vitamin_k: true, bcg: true, polio0: true, hepb0: true })), "id");
  log(`${surg.length} interventions, ${img.length} examens d'imagerie, ${dl.length} accouchements`);

  // ------------------------------------------------ laboratoire
  const P = (name, unit, min, max) => ({ name, unit, min, max, crit_min: null, crit_max: null });
  const tests = await insertMany("lab_tests", [
    { name: "Numération formule sanguine (NFS)", price: 6000, parameters: [P("Globules blancs", "10³/µL", 4, 10), P("Hémoglobine", "g/dL", 12, 16), P("Plaquettes", "10³/µL", 150, 400)] },
    { name: "Goutte épaisse (paludisme)", price: 2000, parameters: [P("Résultat"), P("Densité parasitaire", "/µL")] },
    { name: "TDR paludisme", price: 1500, parameters: [P("Résultat")] },
    { name: "Glycémie à jeun", price: 2000, parameters: [P("Glycémie", "g/L", 0.7, 1.1)] },
    { name: "Créatinine", price: 3000, parameters: [P("Créatinine", "mg/L", 6, 12)] },
    { name: "Transaminases (ASAT/ALAT)", price: 6000, parameters: [P("ASAT", "UI/L", 0, 40), P("ALAT", "UI/L", 0, 40)] },
    { name: "Groupe sanguin / Rhésus", price: 3000, parameters: [P("Groupe"), P("Rhésus")] },
    { name: "Examen cytobactériologique des urines (ECBU)", price: 7000, parameters: [P("Leucocytes", "/mm³", 0, 10), P("Culture")] },
  ].map((t) => ({ ...t, clinic_id: clinic })), "id, name, price, parameters");
  const value = (pr) => {
    if (pr.min == null) return pr.name === "Résultat" ? pick(["Négatif", "Négatif", "Positif"]) : pr.name === "Groupe" ? pick(["O", "A", "B", "AB"]) : pr.name === "Rhésus" ? pick(["+", "+", "-"]) : pr.name === "Culture" ? pick(["Stérile", "Stérile", "E. coli > 10⁵ UFC/mL"]) : String(int(500, 40000));
    const span = pr.max - pr.min || pr.max || 1; const v = chance(0.2) ? pr.max + span * (0.1 + rnd() * 0.6) : pr.min + span * rnd();
    return String(Math.round(v * 10) / 10).replace(".", ",");
  };
  const lo = await insertMany("lab_orders", Array.from({ length: 1400 }, () => { const d = at(addDays(start, int(0, Math.floor((today - start) / 86_400_000))), int(8, 11)); return { clinic_id: clinic, patient_id: pick(patients).id, doctor_id: users[pick(doctors)[0]], status: d < addDays(today, -1) ? "validee" : "demandee", created_at: iso(d) }; }), "id");
  const loi = await insertMany("lab_order_items", lo.flatMap((o) => Array.from({ length: int(1, 2) }, () => { const t = pick(tests); return { order_id: o.id, clinic_id: clinic, test_id: t.id, test_name: t.name, price: t.price, parameters: t.parameters }; })), "id, order_id, parameters");
  const loStatus = await selectIn("lab_orders", "id, status, created_at", lo.map((o) => o.id));
  await insertMany("lab_results", loStatus.filter((o) => o.status === "validee").map((o) => ({ order_id: o.id, clinic_id: clinic, validated_by: users.labo, validated_at: iso(new Date(new Date(o.created_at).getTime() + int(2, 6) * 3600000)),
    results: Object.fromEntries(loi.filter((i) => i.order_id === o.id).map((i) => [i.id, Object.fromEntries(i.parameters.map((pr) => [pr.name, value(pr)]))])) })), "order_id");
  log(`${lo.length} demandes de laboratoire`);

  // ------------------------------------------------ pharmacie
  const drugs = await q(db.from("drugs").select("id, dci, price").eq("clinic_id", clinic).eq("active", true).order("dci").limit(60), "médicaments");
  const lots = [];
  drugs.forEach((dr, i) => {
    if (i % 17 === 5) return; // quelques ruptures
    lots.push({ clinic_id: clinic, drug_id: dr.id, lot_number: `L${2600 + i}A`, expiry: day(addDays(today, i % 13 === 0 ? int(20, 80) : int(200, 700))), quantity: i % 9 === 0 ? int(3, 8) : int(60, 600), unit_cost: Math.max(50, Math.round((dr.price || 500) * 0.6)), supplier: pick(["Laborex Sénégal", "PNA", "Cophase"]) });
  });
  await insertMany("stock_lots", lots, "id");
  for (const [i, dr] of drugs.entries()) if (i % 9 === 0 || i % 17 === 5) await db.from("drugs").update({ reorder_level: 20 }).eq("id", dr.id);
  log(`${lots.length} lots en stock`);

  // ------------------------------------------------ équipements et maintenance
  const EQ = [["Respirateur de réanimation", 1, "REA"], ["Respirateur de réanimation", 1, "REA"], ["Moniteur multiparamétrique", 1, "REA"], ["Moniteur multiparamétrique", 1, "URG"], ["Défibrillateur", 1, "URG"],
    ["Échographe", 2, "IMG"], ["Radiographie numérique", 2, "IMG"], ["Scanner 16 coupes", 2, "IMG"], ["Analyseur de biochimie", 2, "LAB"], ["Automate d'hématologie", 2, "LAB"],
    ["Table d'opération", 1, "BLOC"], ["Bistouri électrique", 2, "BLOC"], ["Autoclave", 2, "STE"], ["Couveuse", 1, "NEO"], ["Couveuse", 1, "NEO"], ["Concentrateur d'oxygène", 1, "MI"],
    ["Groupe électrogène 250 kVA", 1, null], ["Réfrigérateur de vaccins", 2, "PHA"], ["Ambulance médicalisée", 2, "URG"], ["Fauteuil de dialyse", 2, "NEP"]];
  const eqRows = await insertMany("equipment", EQ.map(([name, crit, code], i) => ({ clinic_id: clinic, name, criticality: crit,
    category: code === "LAB" ? "laboratoire" : code === "IMG" ? "imagerie" : name.startsWith("Groupe") ? "energie" : name.startsWith("Réfrigérateur") ? "froid" : name.startsWith("Ambulance") ? "vehicule" : "biomedical", department_id: code ? dep[code]?.id ?? null : null,
    brand: pick(["Mindray", "Philips", "GE Healthcare", "Dräger", "Siemens"]), serial_number: `SN-${100000 + i * 37}`, acquired_on: day(addDays(today, -int(200, 2500))), purchase_price: int(2, 60) * 1_000_000 })), "id, name");
  await q(db.from("equipment").update({ status: "en_panne" }).eq("id", eqRows[1].id), "panne");
  await q(db.from("equipment").update({ status: "en_maintenance" }).eq("id", eqRows[6].id), "maintenance");
  await q(db.from("equipment").update({ status_since: iso(addDays(today, -9)) }).eq("id", eqRows[1].id), "date de panne");
  await q(db.from("equipment").update({ status_since: iso(addDays(today, -2)) }).eq("id", eqRows[6].id), "date de maintenance");
  await insertMany("work_orders", [
    { clinic_id: clinic, equipment_id: eqRows[1].id, kind: "corrective", priority: "urgente", title: "Alarme de pression permanente", equipment_down: true, status: "attente_piece", reported_by: users.infirmier },
    { clinic_id: clinic, equipment_id: eqRows[6].id, kind: "corrective", priority: "haute", title: "Détecteur : images bruitées", equipment_down: true, status: "pris_en_charge", reported_by: users.imagerie },
    { clinic_id: clinic, equipment_id: eqRows[12].id, kind: "corrective", priority: "normale", title: "Joint de porte usé", status: "ouvert", reported_by: users.infirmier },
  ], "id");
  await insertMany("maintenance_plans", eqRows.slice(0, 10).map((e, i) => ({ clinic_id: clinic, equipment_id: e.id, label: "Maintenance préventive", kind: "preventive", frequency_days: pick([90, 180, 365]), next_due_on: day(addDays(today, i < 2 ? -int(5, 20) : int(5, 120))) })), "id");
  log(`${eqRows.length} équipements, 3 ordres de travail`);

  // ------------------------------------------------ personnel et paie
  const JOBS = [["Médecin interniste", 900000, true, "MI"], ["Pédiatre", 950000, true, "PED"], ["Chirurgien", 1100000, true, "CGD"], ["Infirmier d'État", 320000, false, "MI"], ["Infirmier d'État", 320000, false, "PED"],
    ["Sage-femme d'État", 340000, false, "GYN"], ["Aide-soignant", 160000, false, "MI"], ["Technicien de laboratoire", 280000, false, "LAB"], ["Manipulateur radio", 300000, false, "IMG"], ["Pharmacien", 750000, true, "PHA"],
    ["Agent d'accueil", 150000, false, null], ["Caissier", 180000, false, null], ["Comptable", 420000, true, null], ["Responsable RH", 450000, true, null], ["Technicien biomédical", 300000, false, null], ["Brancardier", 110000, false, "URG"]];
  const accountFor = { "Médecin interniste": "medecin1", "Pédiatre": "medecin2", "Chirurgien": "medecin3", "Pharmacien": "pharmacie", "Agent d'accueil": "accueil", "Caissier": "caisse", "Comptable": "comptable", "Responsable RH": "rh", "Technicien biomédical": "technique" };
  const used = new Set();
  const emps = Array.from({ length: 34 }, (_, i) => {
    const [job, base, cadre, code] = JOBS[i % JOBS.length];
    const sex = chance(0.5) ? "F" : "M"; const acc = accountFor[job] && !used.has(job) ? (used.add(job), users[accountFor[job]]) : null;
    const cdd = !cadre && chance(0.25);
    return { clinic_id: clinic, profile_id: acc, first_name: pick(sex === "F" ? F : M), last_name: pick(L), sex, job_title: job, is_cadre: cadre, department_id: code ? dep[code]?.id ?? null : null,
      contract_type: i === 33 ? "fonctionnaire" : cdd ? "cdd" : "cdi", hire_date: day(addDays(today, -int(cdd ? 90 : 300, cdd ? 300 : 4000))), contract_end: cdd ? day(addDays(today, int(15, 200))) : null,
      base_salary: i === 33 ? 0 : base + int(0, 8) * 10000, housing_allowance: cadre ? 100000 : 30000, transport_allowance: 26000, marital_status: pick(["celibataire", "marie", "marie"]), children: int(0, 4),
      payment_method: pick(["virement", "virement", "wave", "orange_money"]) };
  });
  const empRows = await insertMany("employees", emps, "id");
  await insertMany("leaves", empRows.slice(3, 9).map((e, i) => ({ clinic_id: clinic, employee_id: e.id, kind: i === 0 ? "maladie" : "annuel", start_date: day(addDays(today, i === 0 ? -20 : int(10, 40))), end_date: day(addDays(today, i === 0 ? -16 : int(45, 55))), status: i % 3 === 2 ? "demande" : "approuve" })), "id");
  const rh = await as("rh");
  for (const m of months.slice(0, 2)) {
    const run = await q(rh.rpc("prepare_pay_run", { p_month: `${m}-01` }), `paie ${m}`);
    await q(rh.rpc("validate_pay_run", { p_run: run }), `validation paie ${m}`);
    await q(rh.rpc("pay_pay_run", { p_run: run, p_date: `${m}-28` }), `paiement paie ${m}`);
  }
  await q(rh.rpc("prepare_pay_run", { p_month: `${months[2]}-01` }), "paie du mois");
  log(`${empRows.length} agents, paie de ${months[0]} et ${months[1]} validée et payée`);

  // ------------------------------------------------ achats et dépenses
  const sup = await insertMany("suppliers", [["Laborex Sénégal", "001234567"], ["Cophase", "002345678"], ["PNA (Pharmacie nationale d'approvisionnement)", null], ["Biomed Afrique", "004567890"], ["SENELEC", null], ["SEN'EAU", null], ["Sonatel Business", null]]
    .map(([name, ninea]) => ({ clinic_id: clinic, name, ninea })), "id, name");
  const S = Object.fromEntries(sup.map((s) => [s.name.split(" ")[0], s.id]));
  const ach = await as("achats"), pha = await as("pharmacie"), cpt = await as("comptable");
  const order = async (supplier, lines, opts = {}) => {
    const o = await q(ach.from("purchase_orders").insert({ clinic_id: clinic, supplier_id: supplier, department_id: opts.dep ?? null, order_date: opts.date ?? day(today), expected_date: opts.expected ?? null, created_by: users.achats }).select("id").single(), "commande");
    await q(ach.from("purchase_order_items").insert(lines.map((l) => ({ clinic_id: clinic, order_id: o.id, ...l }))), "lignes de commande");
    return o.id;
  };
  const d0 = drugs[1], d1 = drugs[2];
  const o1 = await order(S.Laborex, [{ kind: "medicament", drug_id: d0.id, label: d0.dci, quantity: 300, unit_price: 120 }, { kind: "medicament", drug_id: d1.id, label: d1.dci, quantity: 200, unit_price: 250 }, { kind: "consommable", label: "Gants d'examen (boîte de 100)", quantity: 50, unit_price: 4500 }], { date: day(addDays(today, -40)), dep: dep.PHA?.id });
  await q(ach.rpc("submit_purchase_order", { p_order: o1 }), "soumission"); await q(ach.rpc("send_purchase_order", { p_order: o1 }), "envoi");
  const items1 = await q(ach.from("purchase_order_items").select("id, kind, quantity").eq("order_id", o1), "lignes");
  await q(pha.rpc("receive_purchase_order", { p_order: o1, p_delivery_note: "BL-4471", p_lines: items1.map((i) => ({ item: i.id, quantity: i.quantity, lot_number: `LX${int(1000, 9999)}`, expiry: day(addDays(today, 500)) })) }), "réception");
  await q(cpt.rpc("invoice_purchase_order", { p_order: o1, p_reference: "LBX-2026-0915", p_amount: 300 * 120 + 200 * 250 + 50 * 4500, p_date: day(addDays(today, -35)), p_due: day(addDays(today, 10)) }), "facture fournisseur");
  const o2 = await order(S.Cophase, [{ kind: "consommable", label: "Seringues 5 ml (boîte de 100)", quantity: 40, unit_price: 6000 }, { kind: "consommable", label: "Compresses stériles", quantity: 100, unit_price: 1500 }], { date: day(addDays(today, -12)), expected: day(addDays(today, -3)) });
  await q(ach.rpc("submit_purchase_order", { p_order: o2 }), "soumission"); await q(ach.rpc("send_purchase_order", { p_order: o2 }), "envoi");
  const o3 = await order(S.Biomed, [{ kind: "equipement", label: "Respirateur de réanimation (remplacement)", quantity: 1, unit_price: 18500000 }], { date: day(today), dep: dep.REA?.id });
  await q(ach.rpc("submit_purchase_order", { p_order: o3 }), "soumission (visa)");
  const inf = await as("infirmier");
  await q(inf.rpc("submit_purchase_request", { p_department: dep.MI?.id, p_justification: "Consommation de 30 boîtes par semaine en médecine, rupture prévue sous 10 jours", p_needed: day(addDays(today, 7)), p_urgent: true,
    p_items: [{ kind: "consommable", label: "Cathéters IV 20G", quantity: 500, estimated_price: 350 }, { kind: "consommable", label: "Perfuseurs", quantity: 300, estimated_price: 400 }] }), "demande d'achat");
  for (const m of months.slice(0, 2)) for (const [s, label, acc, amt] of [[S.SENELEC, "Électricité", "6052", int(16, 22) * 100000], [S["SEN'EAU"], "Eau", "6051", int(3, 5) * 100000], [S.Sonatel, "Internet et téléphone", "628", 185000]]) {
    const x = await q(cpt.from("expenses").insert({ clinic_id: clinic, supplier_id: s, account: acc, label: `${label} ${m}`, amount: amt, expense_date: `${m}-20`, due_date: `${m}-28`, reference: `F-${m.replace("-", "")}-${acc}`, created_by: users.comptable }).select("id").single(), "dépense");
    await q(cpt.from("expense_payments").insert({ clinic_id: clinic, expense_id: x.id, amount: amt, method: "banque", paid_on: `${m}-27`, created_by: users.comptable }), "paiement dépense");
  }
  log("achats (commande reçue et facturée, livraison en retard, équipement à viser, demande urgente) et dépenses courantes");

  // ------------------------------------------------ qualité
  const INC = [["chute", 2, "Patiente retrouvée au sol en sortant du lit la nuit, barrières non relevées.", false], ["medicament", 4, "Erreur de dose d'insuline (10 UI au lieu de 1 UI) détectée par l'infirmière de nuit, glycémie surveillée.", true],
    ["infection", 3, "Infection urinaire fébrile au 5e jour de sondage vésical.", false], ["identitovigilance", 3, "Prélèvement étiqueté au nom d'un autre patient de la même chambre, détecté au laboratoire.", false],
    ["materiel", 3, "Panne du respirateur n° 2 en cours de ventilation, relais immédiat sur ballon puis respirateur n° 1.", false], ["chute", 1, "Chute sans conséquence d'un enfant dans le couloir des urgences.", false],
    ["infection", 3, "Infection du site opératoire après appendicectomie, germe multirésistant.", false], ["agression", 2, "Agression verbale d'une infirmière par un accompagnant aux urgences.", true],
    ["escarre", 2, "Escarre talonnière de stade 2 apparue au 8e jour d'hospitalisation.", false], ["soins", 3, "Retard de 4 heures dans l'administration d'un antibiotique prescrit en urgence.", false]];
  const incRows = await insertMany("incidents", INC.map(([category, severity, description, anonymous], i) => ({ clinic_id: clinic, category, severity, description, anonymous, reported_by: anonymous ? null : pick([users.infirmier, users.medecin1, users.labo]),
    occurred_at: iso(at(addDays(start, int(0, Math.floor((today - start) / 86_400_000) - 1)), int(0, 23))), department_id: pick([dep.MI?.id, dep.URG?.id, dep.CGD?.id, dep.PED?.id]),
    infection_site: category === "infection" ? (i === 2 ? "urinaire" : "site_operatoire") : null, germ: category === "infection" ? (i === 2 ? "Escherichia coli" : "Klebsiella pneumoniae") : null, multiresistant: category === "infection" ? i === 6 : null })), "id, category");
  const qua = await as("qualite");
  for (const [i, inc] of incRows.entries()) {
    if (i >= 7) continue;
    await q(qua.from("incidents").update({ status: "en_analyse", avoidable: pick(["oui", "oui", "indetermine"]), root_causes: [pick(["equipe", "tache", "organisation"]), "environnement"], analysis: "Analyse réalisée en revue de morbi-mortalité : défaut de vérification et de transmission entre équipes." }).eq("id", inc.id), "analyse");
    if (i < 5) await q(qua.from("corrective_actions").insert({ clinic_id: clinic, incident_id: inc.id, title: pick(["Double vérification des médicaments à haut risque", "Check-list de sécurité au coucher", "Étiquetage des tubes au lit du patient", "Protocole de pose et de retrait des sondes"]), owner_id: pick([users.infirmier, users.medecin1, users.pharmacie]), due_date: day(addDays(today, i < 2 ? -int(3, 10) : int(10, 40))), status: i === 0 ? "fait" : "a_faire" }), "action");
  }
  log(`${incRows.length} événements indésirables, analyses et plan d'actions`);

  // ------------------------------------------------ surveillance : cas suspects, transmissions, rapports hebdomadaires
  const kidsP = patients.filter((p) => p.birth_date > day(addDays(today, -10 * 365)));
  await insertMany("idsr_cases", [
    { clinic_id: clinic, patient_id: kidsP[0].id, disease_code: "rougeole", onset_date: day(addDays(today, -3)), detected_at: iso(addDays(new Date(), -2)), classification: "suspect", sample_taken: true, sample_date: day(addDays(today, -2)), vaccination: "non_vaccine", exposure: "Deux enfants du même quartier avec éruption fébrile", created_by: users.medecin2 },
    { clinic_id: clinic, patient_id: kidsP[1].id, disease_code: "meningite", onset_date: day(addDays(today, -20)), detected_at: iso(addDays(new Date(), -19)), classification: "confirme", sample_taken: true, sample_date: day(addDays(today, -19)), lab_result: "LCR trouble, méningocoque W identifié (laboratoire de référence)", vaccination: "inconnu", outcome: "gueri", district_status: "transmis", district_reference: "Appel au médecin-chef de district", created_by: users.medecin2 },
    { clinic_id: clinic, patient_id: kidsP[2].id, disease_code: "pfa", onset_date: day(addDays(today, -1)), detected_at: iso(new Date(Date.now() - 30 * 3600000)), classification: "suspect", vaccination: "vaccine", vaccine_doses: 3, created_by: users.medecin2 },
  ], "id");
  // les cas de plus de deux jours ont été transmis au district
  await q(db.from("idsr_cases").update({ district_status: "transmis", district_reference: "Rapport transmis au point focal du district" }).eq("clinic_id", clinic).eq("district_status", "a_transmettre").lt("detected_at", iso(addDays(new Date(), -2))), "transmission des cas");
  const med = await as("medecin1");
  const wk = (d0) => { const t = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate())); const dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return [t.getUTCFullYear(), Math.ceil(((t - y0) / 86400000 + 1) / 7)]; };
  let nWeeks = 0;
  for (let k = 10; k >= 2; k--) { const [y, w] = wk(addDays(today, -7 * k)); if (addDays(today, -7 * k) < start) continue; const { error } = await med.rpc("submit_idsr_week", { p_year: y, p_week: w, p_comment: "" }); if (!error) nWeeks++; }
  const { count: nCases } = await db.from("idsr_cases").select("id", { count: "exact", head: true }).eq("clinic_id", clinic);
  log(`surveillance : ${nCases} cas, ${nWeeks} rapports hebdomadaires transmis (la semaine dernière reste à transmettre)`);

  // ------------------------------------------------ dossier clinique : vaccinations, constantes, documents
  const adults = patients.filter((p) => p.birth_date < day(addDays(today, -18 * 365)));
  const refW = (p, t) => { const m = (t - new Date(`${p.birth_date}T00:00:00Z`)) / (30.4375 * 86400000); const med = [[0, 3.25], [6, 7.6], [12, 9.25], [24, 11.85], [36, 14.1], [48, 16.2], [60, 18.25]];
    for (let i = 1; i < med.length; i++) if (m <= med[i][0]) return med[i - 1][1] + (med[i][1] - med[i - 1][1]) * (m - med[i - 1][0]) / (med[i][0] - med[i - 1][0]); return 18.25; };
  const SCHED = [["BCG", 1, 0], ["HEPB", 0, 0], ["VPO", 0, 0], ...[1, 2, 3].flatMap((n) => [["PENTA", n, [42, 70, 98][n - 1]], ["VPO", n, [42, 70, 98][n - 1]], ["PCV", n, [42, 70, 98][n - 1]]]),
    ["ROTA", 1, 42], ["ROTA", 2, 70], ["VPI", 1, 98], ["RR", 1, 270], ["VAA", 1, 270], ["MENA", 1, 270], ["VPI", 2, 270], ["RR", 2, 450]];
  const under5 = patients.filter((p) => p.birth_date > day(addDays(today, -5 * 365))).slice(0, 60);
  const vac = [];
  under5.forEach((p, i) => {
    const b = new Date(`${p.birth_date}T12:00:00Z`), dropout = i % 5 === 0 ? 98 : i % 7 === 0 ? 270 : 9999;
    for (const [vaccine, dose, ageD] of SCHED) {
      const d = addDays(b, ageD + int(0, ageD === 0 ? 0 : 10));
      if (d > today || ageD >= dropout) continue;
      vac.push({ clinic_id: clinic, patient_id: p.id, vaccine, dose, given_on: day(d), lot_number: `${vaccine}-${int(1000, 9999)}`, site: vaccine === "VPO" || vaccine === "ROTA" ? "Oral" : pick(["Cuisse gauche", "Cuisse droite"]),
        strategy: pick(["fixe", "fixe", "fixe", "avancee"]), given_elsewhere: d < start, given_by_name: d < start ? "Carnet de santé" : "Awa Gueye (infirmière)" });
    }
  });
  await insertMany("vaccinations", vac, "id");
  const inBedNow = (await q(db.from("admissions").select("id, patient_id, admitted_at").eq("clinic_id", clinic).eq("status", "en_cours").limit(25), "séjours en cours"));
  const vit = [];
  for (const a of inBedNow) {
    const p = pmap[a.patient_id]; const kid = p.birth_date > day(addDays(today, -5 * 365)); const fever = chance(0.4);
    for (let t = new Date(a.admitted_at); t < new Date(); t = new Date(t.getTime() + 8 * 3600000)) {
      const k = (t - new Date(a.admitted_at)) / 86400000;
      vit.push({ clinic_id: clinic, patient_id: a.patient_id, admission_id: a.id, taken_by: users.infirmier, taken_at: iso(t),
        temp: Math.round((fever ? 39.4 - Math.min(2.2, k * 0.6) : 37) * 10 + int(-3, 3)) / 10, hr: (kid ? 120 : 82) + int(-10, 15) - Math.round(k * 2),
        sys: kid ? null : 125 + int(-15, 20), dia: kid ? null : 78 + int(-10, 10), rr: (kid ? 30 : 18) + int(-3, 4), spo2: 96 + int(-3, 3), consciousness: "A",
        weight: kid ? Math.round((refW(p, t) + (rnd() - 0.6)) * 10) / 10 : null });
    }
  }
  await insertMany("vitals", vit, "id");
  const docs = [
    ["arret_travail", "Arrêt de travail", "Je soussigné, Dr Mamadou Diallo, certifie que l'état de santé du patient nécessite un arrêt de travail pour la période indiquée, sauf complication.", 0, 5],
    ["certificat_medical", "Certificat médical", "Je soussigné, Dr Mamadou Diallo, certifie avoir examiné ce jour le patient et constaté une plaie superficielle de l'avant-bras droit, suturée (4 points).", null, null],
    ["certificat_aptitude", "Certificat d'aptitude au sport", "Je soussigné, Dr Fatou Sarr, certifie n'avoir constaté aucune contre-indication cliniquement décelable à la pratique du football en compétition.", null, null],
  ];
  for (const [i, [kind, title, body, s0, s1]] of docs.entries()) {
    await q(db.from("medical_documents").insert({ clinic_id: clinic, patient_id: adults[100 + i].id, kind, title, body, author_id: users[i === 2 ? "medecin2" : "medecin1"],
      start_date: s0 === null ? null : day(addDays(today, -s0)), end_date: s1 === null ? null : day(addDays(today, s1 - 1)) }), "document médical");
  }
  log(`${vac.length} vaccinations (${under5.length} enfants, quelques retards), ${vit.length} relevés de constantes, ${docs.length} documents médicaux`);

  // ------------------------------------------------ références vers les établissements partenaires
  const fac = await insertMany("partner_facilities", [
    ["Hôpital Principal de Dakar", "hopital_national", "Dakar", "Dakar Centre"], ["CHNU de Fann", "hopital_national", "Dakar", "Dakar Centre"],
    ["Hôpital pour enfants Albert Royer", "hopital_national", "Dakar", "Dakar Centre"], ["Centre de santé de Pikine", "centre", "Dakar", "Pikine"],
    ["Poste de santé de Thiaroye", "poste", "Dakar", "Thiaroye"],
  ].map(([name, level, region, district]) => ({ clinic_id: clinic, name, level, region, district })), "id, name");
  const FAC = Object.fromEntries(fac.map((f) => [f.name.split(" ").slice(0, 2).join(" "), f.id]));
  const REFS = [
    ["CHNU de", "Neurochirurgie", "urgente", "Traumatisme crânien grave, scanner et avis neurochirurgical", "S06.9", "terminee", "Hématome extradural opéré. Sortie à J6 sans séquelle. Contrôle à 1 mois en consultation."],
    ["Hôpital Principal", "Cardiologie", "normale", "Coronarographie pour angor d'effort", "I20.9", "terminee", "Lésion monotronculaire, angioplastie réalisée. Aspirine et clopidogrel 12 mois, suivi trimestriel."],
    ["Hôpital pour", "Hémato-oncologie pédiatrique", "normale", "Bilan d'une anémie sévère avec adénopathies", "D50.9", "prise_en_charge", null],
    ["Hôpital Principal", "Néphrologie", "urgente", "Insuffisance rénale aiguë, dialyse à discuter", null, "envoyee", null],
    ["CHNU de", "Neurologie", "normale", "Épilepsie mal équilibrée sous traitement", null, "refusee", null],
  ];
  for (const [i, [f, specialty, urgency, reason, icd, status, counter]] of REFS.entries()) {
    const t = addDays(new Date(), -int(3, 40));
    const r = (await q(db.from("referrals").insert({ clinic_id: clinic, direction: "sortante", patient_id: (i === 2 ? kidsP[5] : adults[i * 7]).id, facility_id: FAC[f], facility_name: "",
      specialty, urgency, reason, icd_code: icd, clinical_summary: "Examen et premiers soins réalisés dans le service.", transport: urgency === "urgente" ? "ambulance" : "personnel",
      referred_by: users.medecin1, referred_at: iso(t) }).select("id").single(), "référence")).id;
    if (status !== "envoyee") await q(db.from("referrals").update({ status, received_at: iso(addDays(t, 0.2)), counter_summary: counter, counter_at: counter ? iso(addDays(t, 7)) : null,
      counter_by_name: counter ? "Service d'accueil" : null, refusal_reason: status === "refusee" ? "Pas de place en hospitalisation, revoir en consultation externe" : null }).eq("id", r), "suite de la référence");
  }
  await q(db.from("referrals").insert({ clinic_id: clinic, direction: "entrante", patient_id: adults[60].id, facility_name: "Poste de santé de Thiaroye", facility_id: FAC["Poste de"],
    referred_by_name: "Infirmier chef de poste", reason: "Fièvre persistante malgré traitement antipaludique", urgency: "normale", received_by: users.accueil }), "référence reçue");
  log("5 références envoyées (2 contre-références reçues, 1 refus), 1 référence reçue");

  // ------------------------------------------------ comptabilité, clôture, rapport mensuel
  const lastDayPrev = day(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0, 12)));
  // comptabilisation semaine par semaine : chaque appel reste sous le délai maximal d'une requête
  for (let d = addDays(start, 6); ; d = addDays(d, 7)) {
    const until = day(d) < lastDayPrev ? day(d) : lastDayPrev;
    await q(cpt.rpc("post_pending", { p_until: until }), "comptabilisation");
    if (until === lastDayPrev) break;
  }
  await q(cpt.rpc("close_period", { p_month: `${months[0]}-01`, p_close: true }), "clôture");
  const dir = await as("direction");
  await q(dir.rpc("sign_monthly_report", { p_month: `${months[0]}-01`, p_comment: "Premier mois complet sur Gravity Santé. Activité conforme aux prévisions." }), "rapport mensuel");
  await q(dir.rpc("sign_monthly_report", { p_month: `${months[1]}-01`, p_comment: "Panne d'un respirateur de réanimation : remplacement demandé (bon de commande en attente de visa). Deux infections associées aux soins analysées." }), "rapport mensuel");
  log(`écritures comptabilisées jusqu'au ${lastDayPrev}, ${months[0]} clôturé, rapports de ${months[0]} et ${months[1]} signés`);

  // modules récents (planning, qualité, cancérologie, essais, SAMU…) : fonction de la base, sous l'identité de chaque rôle
  log(`modules récents : ${await q(db.rpc("seed_demo_modules", { p_clinic: clinic }), "modules récents")}`);
  log(`tableaux de bord : ${await q(db.rpc("seed_demo_dashboards", { p_clinic: clinic }), "tableaux de bord")}`);
  log(`équipe fictive : ${await q(db.rpc("seed_demo_staff", { p_clinic: clinic }), "équipe fictive")}`);
  log(`modules des lots 158 à 182 : ${await q(db.rpc("seed_demo_recent", { p_clinic: clinic }), "modules récents (2)")}`);
  await q(db.rpc("seed_demo_services", { p_clinic: clinic }), "tarifs et unités des nouveaux services");
  for (const f of ["seed_demo_maintenance", "seed_demo_regulatory", "seed_demo_energy", "seed_demo_rounds", "seed_demo_vigilance", "seed_demo_laundry", "seed_demo_kitchen", "seed_demo_waste", "seed_demo_porter"]) await q(db.rpc(f, { p_clinic: clinic }), `services techniques (${f})`);
  for (const f of ["seed_demo_companions", "seed_demo_credentials", "seed_demo_time", "seed_demo_hr_more", "seed_demo_quality_more", "seed_demo_crisis", "seed_demo_security", "seed_demo_tension", "seed_demo_fleet", "seed_demo_real_estate", "seed_demo_contracts", "seed_demo_imaging_more", "seed_demo_echo_blood_eye", "seed_demo_care_programs", "seed_demo_data_protection"]) await q(db.rpc(f, { p_clinic: clinic }), `gestion de l'établissement (${f})`);
  await q(db.rpc("prepare_demo_day", { p_clinic: clinic, p_force: false }), "journée de démonstration");
  const teams = await seedDemoTeams(db, clinic, { limit: 500, domain: DOMAIN });
  log(`équipes des services : ${teams.created} agent(s) de démonstration`);
  log(`Établissement de démonstration prêt : ${NAME}`);
  log(`Connexion : demo@${DOMAIN}, puis « Voir l'application en tant que » pour changer de rôle. Autres comptes (même mot de passe) : demo.<rôle>@${DOMAIN}.`);
  return { clinic, login: `demo@${DOMAIN}` };
}
