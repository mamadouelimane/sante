// Gravity Santé — fonctionnement sans réseau.
// Ressources de l'application : cache d'abord. Pages : réseau d'abord ; hors ligne, seules
// la fiche de secours et les pages de soins déjà consultées sont servies, sinon la page « hors ligne ».
const STATIC = "gs-static-v1";
const PAGES = "gs-pages-v1";
const KEEP = ["/secours", "/soins", "/hors-ligne"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(PAGES).then((c) => c.add("/hors-ligne")).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![STATIC, PAGES].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", (e) => {
  // déconnexion : on efface les pages mises en cache (données de patients)
  if (e.data === "clear") e.waitUntil(caches.delete(PAGES).then(() => caches.open(PAGES)).then((c) => c.add("/hors-ligne")));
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
