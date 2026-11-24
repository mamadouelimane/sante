#!/usr/bin/env node
// Test de charge simple et reproductible : N utilisateurs simultanés qui enchaînent les pages les plus utilisées.
// Usage : node scripts/charge.mjs <url> <courriel> <mot-de-passe> [utilisateurs=20] [durée_s=60]
const [base, email, password, U = "20", D = "60"] = process.argv.slice(2);
if (!base || !email || !password) { console.error("usage: node scripts/charge.mjs <url> <courriel> <mot-de-passe> [utilisateurs] [durée_s]"); process.exit(1); }
const PAGES = ["/", "/patients", "/rendez-vous", "/opd", "/labo", "/pharmacie", "/factures", "/lits", "/urgences", "/tableaux-de-bord/direction-generale"];

async function login() {
  const r = await fetch(`${base}/connexion`, { redirect: "manual" });
  const html = await r.text();
  const action = html.match(/name="\$ACTION_ID_([a-f0-9]+)"/)?.[1];
  const jar = new Map();
  const keep = (res) => { for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); } };
  keep(r);
  const fd = new FormData(); if (action) fd.set(`$ACTION_ID_${action}`, ""); fd.set("email", email); fd.set("password", password);
  const res = await fetch(`${base}/connexion`, { method: "POST", body: fd, redirect: "manual", headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
  keep(res);
  if (![...jar.keys()].some((k) => k.includes("auth-token"))) throw new Error("connexion refusée");
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

const cookie = await login();
const times = [], errors = []; const end = Date.now() + Number(D) * 1000;
async function user(n) {
  let i = n;
  while (Date.now() < end) {
    const p = PAGES[i++ % PAGES.length], t = performance.now();
    try { const r = await fetch(base + p, { headers: { cookie }, redirect: "manual" }); await r.arrayBuffer(); if (r.status >= 400 || (r.status >= 300 && r.headers.get("location")?.includes("connexion"))) errors.push(`${p} ${r.status}`); }
    catch (e) { errors.push(`${p} ${e.message}`); }
    times.push(performance.now() - t);
  }
}
const t0 = Date.now();
await Promise.all(Array.from({ length: Number(U) }, (_, n) => user(n)));
times.sort((a, b) => a - b);
const q = (x) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * x))]);
const out = { utilisateurs: Number(U), duree_s: Math.round((Date.now() - t0) / 1000), pages_servies: times.length, pages_par_seconde: +(times.length / ((Date.now() - t0) / 1000)).toFixed(1), mediane_ms: q(0.5), p95_ms: q(0.95), p99_ms: q(0.99), erreurs: errors.length, taux_erreur: +(errors.length / Math.max(1, times.length) * 100).toFixed(2) };
console.log(JSON.stringify(out, null, 2));
if (errors.length) console.error("Exemples d'erreurs :", [...new Set(errors)].slice(0, 5));
