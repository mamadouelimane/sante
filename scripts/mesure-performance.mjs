// Mesure du temps de réponse des pages les plus utilisées (temps jusqu'à la fin de la réponse HTML, meilleur de 3 essais).
// Usage : npm i --no-save playwright-core && npx playwright-core install chromium
//         BASE=https://… EMAIL=… MOT_DE_PASSE=… node scripts/mesure-performance.mjs [pages…]
// Le mot de passe est lu dans l'environnement, jamais écrit dans le dépôt. Objectif : moins de 800 ms par page en production.
import { chromium } from "playwright-core";

const BASE = process.env.BASE ?? "http://localhost:3000", OBJECTIF = Number(process.env.OBJECTIF_MS ?? 800);
if (!process.env.EMAIL || !process.env.MOT_DE_PASSE) { console.error("Renseignez EMAIL et MOT_DE_PASSE dans l'environnement."); process.exit(1); }
const pages = process.argv.slice(2).length ? process.argv.slice(2) : ["/", "/patients", "/opd", "/urgences", "/lits", "/lits/capacite", "/admissions", "/soins",
  "/maternite", "/bloc", "/labo", "/pharmacie", "/imagerie", "/factures", "/caisse", "/tiers-payant", "/rendez-vous", "/logistique", "/maintenance", "/rh"];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? undefined });
const page = await (await browser.newContext()).newPage();
await page.goto(`${BASE}/connexion`);
await page.fill('input[name="email"]', process.env.EMAIL); await page.fill('input[name="password"]', process.env.MOT_DE_PASSE);
await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/connexion")), page.click('button[type="submit"]')]);
const rows = [];
for (const u of pages) {
  const t = [];
  for (let i = 0; i < 3; i++) { await page.goto(BASE + u, { waitUntil: "load" }); t.push(await page.evaluate(() => Math.round(performance.getEntriesByType("navigation")[0].responseEnd))); }
  rows.push({ page: u, ms: Math.min(...t) });
}
await browser.close();
rows.sort((a, b) => b.ms - a.ms);
for (const r of rows) console.log(`${String(r.ms).padStart(6)} ms  ${r.ms > OBJECTIF ? "AU-DESSUS DE L'OBJECTIF" : "ok"}  ${r.page}`);
console.log(`\n${rows.filter((r) => r.ms <= OBJECTIF).length}/${rows.length} pages sous ${OBJECTIF} ms`);
process.exit(rows.some((r) => r.ms > OBJECTIF) ? 2 : 0);
