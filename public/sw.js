// Gravity Santé — fonctionnement sans réseau.
// Ressources de l'application : cache d'abord. Pages : réseau d'abord ; hors ligne, seules
// la fiche de secours et les pages de soins déjà consultées sont servies, sinon la page « hors ligne ».
const STATIC = "gs-static-v1";
const PAGES = "gs-pages-v2";
const KEEP = ["/secours", "/soins", "/hors-ligne", "/chevet", "/asc"];

// la page « hors ligne » et tous les fichiers dont elle a besoin pour s'afficher sans réseau
function cacheShell(path) {
  return fetch(path).then((res) => {
    if (!res.ok || res.redirected) throw new Error("Page hors ligne indisponible");
    const copy = res.clone();
    return caches.open(PAGES).then((c) => c.put(path, copy)).then(() => res.text());
  }).then((html) => {
    const urls = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
    return caches.open(STATIC).then((c) => Promise.all(urls.map((u) => c.add(u).catch(() => {}))));
  });
}
// la page « hors ligne » et l'application des agents communautaires (sans données de patients dans le HTML)
function cacheOfflinePage() {
  return Promise.all([cacheShell("/hors-ligne"), cacheShell("/hors-ligne/plan-blanc"), cacheShell("/asc").catch(() => {})]);
}
self.addEventListener("install", (e) => {
  e.waitUntil(cacheOfflinePage().then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![STATIC, PAGES].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  // déconnexion : on efface les pages mises en cache (données de patients)
  if (e.data === "clear") e.waitUntil(caches.delete(PAGES).then(cacheOfflinePage));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/icon.svg") {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); return res; })));
    return;
  }
  if (req.mode === "navigate") {
    const keep = KEEP.some((p) => url.pathname === p || url.pathname.startsWith(p + "/"));
    e.respondWith(fetch(req).then((res) => {
      if (keep && res.ok && !res.redirected) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(url.pathname, copy)); }
      return res;
    }).catch(() => caches.match(url.pathname).then((hit) => hit || caches.match("/hors-ligne"))));
  }
});
