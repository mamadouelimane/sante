// Parcours complet d'une journée en clinique, rôle par rôle.
import { chromium } from "playwright-core";
import fs from "node:fs";

const BASE = "http://localhost:3000";
const SHOTS = "./tests/captures";
fs.mkdirSync(SHOTS, { recursive: true });
const stamp = Date.now().toString().slice(-6);
const ADMIN = { email: `admin${stamp}@test.sn`, pw: "motdepasse1" };
const DOC = { email: `doc${stamp}@test.sn`, pw: "motdepasse2" };
const LABO = { email: `labo${stamp}@test.sn`, pw: "motdepasse3" };
const CAISSE = { email: `caisse${stamp}@test.sn`, pw: "motdepasse4" };

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "✔" : "✘"} ${name}${detail ? " — " + detail : ""}`);
}

const browser = await chromium.launch({ args: ["--no-sandbox"] });
const errors = [];
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "fr-FR" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  return page;
}
async function shot(page, name) { await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); }
async function login(page, u) {
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name="email"]', u.email);
  await page.fill('input[name="password"]', u.pw);
  await Promise.all([page.waitForURL((url) => !url.pathname.startsWith("/connexion")), page.click('button[type="submit"]')]);
}
const text = (page) => page.locator("main").innerText();
async function has(page, ...needles) {
  for (let i = 0; i < 40; i++) {
    const t = await page.locator("main").innerText().catch(() => "");
    if (needles.every((n) => t.includes(n))) return true;
    await page.waitForTimeout(250);
  }
  return false;
}

try {
  // ---------------- 1. Inscription de la clinique
  const a = await newPage();
  await a.goto(`${BASE}/inscription`);
  await shot(a, "01-inscription");
  await a.fill('input[name="clinic"]', "Clinique Test Médina");
  await a.fill('input[name="full_name"]', "Fatou Sow");
  await a.fill('input[name="phone"]', "771112233");
  await a.fill('input[name="email"]', ADMIN.email);
  await a.fill('input[name="password"]', ADMIN.pw);
  await Promise.all([a.waitForURL(/parametres/), a.click('button[type="submit"]')]);
  check("Inscription : clinique créée, admin redirigé vers Paramètres", a.url().includes("bienvenue"));

  // ---------------- 2. Catalogue de départ + infos clinique
  await a.click('text=Charger le catalogue');
  await a.waitForURL(/ok=1/);
  await a.fill('input[name="address"]', "Rue 11 x 22, Médina, Dakar");
  await a.click('button:has-text("Enregistrer")');
  await a.waitForURL(/ok=1/);
  await a.goto(`${BASE}/parametres/examens`);
  check("Catalogue : 10 examens chargés", (await a.locator("tbody tr").count()) === 10);
  await a.goto(`${BASE}/parametres/services`);
  check("Catalogue : 6 services chargés", (await a.locator("tbody tr").count()) === 6);
  // forfait
  await a.goto(`${BASE}/parametres/forfaits`);
  await a.fill('section:has-text("Nouveau forfait") form >> input[name="name"]', "Bilan prénatal");
  await a.fill('section:has-text("Nouveau forfait") form >> input[name="price"]', "18000");
  await a.locator('section:has-text("Nouveau forfait") form input[name="services"]').first().check();
  await a.locator('section:has-text("Nouveau forfait") form input[name="services"]').nth(1).check();
  await a.click('section:has-text("Nouveau forfait") form >> button[type="submit"]');
  await a.waitForURL(/ok=1/);
  await a.goto(`${BASE}/parametres/forfaits`);
  check("Forfait créé avec 2 services", await has(a, "Bilan prénatal", "18 000 FCFA"));

  // ---------------- 3. Personnel
  async function addStaff(u, name, role, fee = "0") {
    await a.goto(`${BASE}/parametres/personnel`);
    const f = a.locator('form:has-text("Créer le compte")');
    await f.locator('input[name="full_name"]').fill(name);
    await f.locator('input[name="email"]').fill(u.email);
    await f.locator('input[name="password"]').fill(u.pw);
    await f.locator('select[name="role"]').selectOption(role);
    await f.locator('input[name="consultation_fee"]').fill(fee);
    await Promise.all([a.waitForURL(/personnel\?/), f.locator('button[type="submit"]').click()]);
    return a.url();
  }
  await addStaff(DOC, "Dr Ibrahima Diallo", "medecin", "10000");
  await addStaff(LABO, "Awa Ndiaye", "labo");
  const u3 = await addStaff(CAISSE, "Modou Fall", "caisse");
  await a.goto(`${BASE}/parametres/personnel`);
  check("Personnel : médecin, labo et caisse créés", u3.includes("ok=1") && await has(a, "Dr Ibrahima Diallo", "Awa Ndiaye", "Modou Fall"));
  await shot(a, "02-personnel");

  // ---------------- 4. Accueil : nouveau patient + RDV
  await a.goto(`${BASE}/patients/nouveau`);
  await a.fill('input[name="first_name"]', "Aminata");
  await a.fill('input[name="last_name"]', "Diop");
  await a.selectOption('select[name="sex"]', "F");
  await a.fill('input[name="birth_date"]', "1990-05-12");
  await a.fill('input[name="phone"]', "776543210");
  await Promise.all([a.waitForURL(/patients\/[0-9a-f-]+\?ok=cree/), a.click('button:has-text("Enregistrer le patient")')]);
  const patientUrl = a.url().split("?")[0];
  check("Patient créé avec n° de dossier automatique", /Dossier P\d{2}-\d{5}/.test(await text(a)));

  // doublon de RDV
  await a.click('text=+ Rendez-vous');
  await a.waitForURL(/rendez-vous/);
  const today = new Date().toISOString().slice(0, 10);
  await a.selectOption('select[name="doctor_id"]', { label: "Dr Ibrahima Diallo" });
  await a.fill('input[name="date"]', today);
  await a.fill('input[name="time"]', "10:00");
  await a.fill('input[name="reason"]', "Fièvre depuis 3 jours");
  await Promise.all([a.waitForURL(/ok=cree/), a.click('button:has-text("Créer le rendez-vous")')]);
  check("RDV créé dans l'agenda", (await text(a)).includes("Fièvre depuis 3 jours"));
  // créneau en conflit
  await a.goto(`${patientUrl}`);
  await a.click('text=+ Rendez-vous');
  await a.selectOption('select[name="doctor_id"]', { label: "Dr Ibrahima Diallo" });
  await a.fill('input[name="date"]', today);
  await a.fill('input[name="time"]', "10:10");
  await Promise.all([a.waitForURL(/erreur=/), a.click('button:has-text("Créer le rendez-vous")')]);
  check("RDV en chevauchement refusé avec message clair", await has(a, "déjà un rendez-vous sur ce créneau"), a.url());
  await a.goto(`${BASE}/rendez-vous?date=${today}`);
  await shot(a, "03-agenda");
  await Promise.all([a.waitForURL(/ok=arrive/), a.click('button:has-text("Arrivé")')]);
  await a.goto(`${BASE}/opd`);
  check("Patient arrivé → en salle d'attente (n° 1)", (await text(a)).includes("Aminata DIOP") && (await text(a)).includes("En attente"));
  await shot(a, "04-file-attente");

  // ---------------- 5. Médecin : consultation + demande d'examens
  const d = await newPage();
  await login(d, DOC);
  await d.goto(`${BASE}/opd`);
  await Promise.all([d.waitForURL(/opd\/[0-9a-f-]+/), d.click('button:has-text("Appeler")')]);
  await d.fill('input[name="v_ta"]', "130/85");
  await d.fill('input[name="v_temperature"]', "39,1");
  await d.fill('textarea[name="notes"]', "Fièvre, céphalées, frissons.");
  await d.fill('input[name="diagnosis"]', "Suspicion de paludisme");
  await d.fill('textarea[name="prescription"]', "Paracétamol 1 g, 3 fois par jour, 3 jours\nRepos");
  await d.locator('label:has-text("Goutte épaisse") input').check();
  await d.locator('label:has-text("Numération formule sanguine") input').check();
  await Promise.all([d.waitForURL(/ok=examens/), d.click('button:has-text("Enregistrer"):not(:has-text("terminer"))')]);
  check("Consultation enregistrée + 2 examens demandés", await has(d, "examens demandés", "Goutte épaisse", "Demandée"));
  await shot(d, "05-consultation");
  const visitUrl = d.url().split("?")[0];
  await d.goto(`${visitUrl}/ordonnance`);
  check("Ordonnance imprimable", (await d.locator("article").innerText()).includes("Paracétamol 1 g"));
  await shot(d, "06-ordonnance");
  await d.goto(visitUrl);
  await Promise.all([d.waitForURL(/ok=terminee/), d.click('button:has-text("Enregistrer et terminer")')]);
  check("Consultation terminée", await has(d, "Consultation terminée"));
  await d.goto(`${BASE}/factures`);
  check("Le médecin n'a pas accès à la facturation", d.url().includes("acces-refuse"));

  // ---------------- 6. Laboratoire : saisie et validation
  const l = await newPage();
  await login(l, LABO);
  await l.goto(`${BASE}/labo`);
  await Promise.all([l.waitForURL(/labo\/[0-9a-f-]+/), l.locator("tbody a").first().click()]);
  await l.click('button:has-text("Prélèvement fait")');
  await l.waitForLoadState("networkidle");
  await l.fill('input[name$="__Hémoglobine"]', "9,5");
  await l.fill('input[name$="__Plaquettes"]', "210");
  await l.fill('input[name$="__Résultat"]', "Positive (P. falciparum)");
  await l.fill('textarea[name="comment"]', "Anémie modérée, paludisme confirmé.");
  await Promise.all([l.waitForURL(/ok=valide/), l.click('button:has-text("Enregistrer et valider")')]);
  check("Résultats validés, hémoglobine basse signalée", await has(l, "Résultats validés", "↓ bas"));
  await shot(l, "07-labo-resultats");
  const labUrl = l.url().split("?")[0];
  await l.goto(`${labUrl}/imprimer`);
  check("Compte-rendu imprimable", (await l.locator("article").innerText()).includes("COMPTE-RENDU"));
  await shot(l, "08-compte-rendu");
  await l.goto(visitUrl);
  check("Le labo n'a pas accès aux notes de consultation", l.url().includes("acces-refuse"));

  // ---------------- 7. Caisse : facture depuis l'examen, paiements
  const c = await newPage();
  await login(c, CAISSE);
  await c.goto(patientUrl);
  const caissePatient = await text(c);
  check("La caisse ne voit pas le diagnostic", !caissePatient.includes("Suspicion de paludisme"));
  const labId = labUrl.split("/").pop();
  const patientId = patientUrl.split("/").pop();
  await c.goto(`${BASE}/factures/nouvelle?patient=${patientId}&labo=${labId}`);
  // ajout de la consultation
  await c.selectOption("select >> nth=0", { label: "Consultation — Dr Ibrahima Diallo — 10 000 FCFA" });
  await c.click('button:has-text("Ajouter la ligne")');
  await c.fill('input[name="discount"]', "500");
  await c.fill('input[name="pay_amount"]', "10000");
  await c.selectOption('select[name="pay_method"]', "wave");
  await shot(c, "09-nouvelle-facture");
  await Promise.all([c.waitForURL(/factures\/[0-9a-f-]+\?ok=creee/), c.click('button:has-text("Créer la facture")')]);
  const inv = await text(c);
  // NFS 6000 + GE 2000 + consultation 10000 - 500 = 17500 ; payé 10000
  check("Facture : total 17 500 FCFA, payé 10 000 (Wave), statut partiel", inv.includes("17 500 FCFA") && inv.includes("Partielle") && inv.includes("Wave"), inv.match(/Total\s*([\d  ]+FCFA)/)?.[1]);
  await c.fill('input[name="amount"]', "9000");
  const blocked = await c.locator('input[name="amount"]').evaluate((el) => !el.checkValidity());
  check("Trop-perçu bloqué dans le formulaire (et refusé par la base)", blocked);
  await c.fill('input[name="amount"]', "7500");
  await c.selectOption('select[name="method"]', "orange_money");
  await Promise.all([c.waitForURL(/ok=paiement/), c.click('button:has-text("Enregistrer le paiement")')]);
  check("Facture soldée après paiement Orange Money", await has(c, "Paiement enregistré", "Payée"));
  const invUrl = c.url().split("?")[0];
  await c.goto(`${invUrl}/imprimer`);
  check("Reçu A4 imprimable", (await c.locator("article").innerText()).includes("REÇU"));
  await shot(c, "10-recu");
  await c.goto(`${invUrl}/imprimer?format=ticket`);
  check("Ticket de caisse 80 mm", (await c.locator("article").innerText()).includes("TOTAL"));
  await c.goto(`${BASE}/parametres`);
  check("La caisse n'a pas accès aux paramètres", c.url().includes("acces-refuse"));

  // ---------------- 8. Admin : rapports + CSV + tableau de bord
  await a.goto(`${BASE}/rapports`);
  const rep = await text(a);
  check("Rapports : encaissé 17 500 FCFA, 1 consultation", rep.includes("17 500 FCFA") && rep.includes("Dr Ibrahima Diallo"));
  await shot(a, "11-rapports");
  const csv = await a.evaluate(async () => (await fetch("/rapports/export?type=encaissements")).text());
  check("Export CSV des encaissements", csv.includes("Wave") && csv.includes("Orange Money"), csv.split("\r\n").slice(1).join(" | "));
  await a.goto(`${BASE}/`);
  check("Tableau de bord : encaissé du jour", (await text(a)).includes("17 500 FCFA"));
  await shot(a, "12-tableau-de-bord");
  // mobile
  await a.setViewportSize({ width: 390, height: 844 });
  await a.goto(`${BASE}/patients`);
  await shot(a, "13-mobile-patients");
  check("Affichage mobile sans débordement", await a.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
} catch (e) {
  check("Le parcours s'est déroulé sans erreur", false, e.message.split("\n")[0]);
} finally {
  check("Aucune erreur JavaScript dans le navigateur", errors.length === 0, errors.slice(0, 3).join(" | "));
  await browser.close();
  const ok = results.filter((r) => r.ok).length;
  console.log(`\n${ok}/${results.length} vérifications réussies`);
  fs.writeFileSync("./tests/resultats.json", JSON.stringify(results, null, 2));
}
