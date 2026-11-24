// Passerelle unique du serveur Gravity Santé : un seul point d'entrée pour les postes de l'hôpital.
//   /rest/v1/*  → PostgREST (API de données)      /auth/v1/* → GoTrue (comptes)      le reste → application
// HTTPS : fournir PASSERELLE_CERT et PASSERELLE_CLE (certificat de l'hôpital), sinon HTTP sur le réseau local.
import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";

const env = (k, d) => process.env[k] ?? d;
const routes = [
  ["/rest/v1", Number(env("PORT_REST", 3001))],
  ["/auth/v1", Number(env("PORT_AUTH", 9999))],
];
const APP = Number(env("PORT_APP", 3000));

function handler(req, res) {
  const r = routes.find(([p]) => req.url === p || req.url.startsWith(p + "/") || req.url.startsWith(p + "?"));
  const port = r ? r[1] : APP;
  const path = r ? req.url.slice(r[0].length) || "/" : req.url;
  const headers = { ...req.headers, "x-forwarded-host": req.headers.host ?? "", "x-forwarded-proto": req.socket.encrypted ? "https" : "http", "x-forwarded-for": req.socket.remoteAddress ?? "" };
  const up = http.request({ host: "127.0.0.1", port, path, method: req.method, headers }, (u) => { res.writeHead(u.statusCode ?? 502, u.headers); u.pipe(res); });
  up.on("error", (e) => { if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain; charset=utf-8" }); res.end(`Service indisponible (${r ? r[0] : "application"}) : ${e.message}`); });
  req.pipe(up);
}

const port = Number(env("PORT_PASSERELLE", 8080)), host = env("HOTE_PASSERELLE", "0.0.0.0");
const cert = env("PASSERELLE_CERT", ""), key = env("PASSERELLE_CLE", "");
const server = cert && key ? https.createServer({ cert: readFileSync(cert), key: readFileSync(key) }, handler) : http.createServer(handler);
server.listen(port, host, () => console.log(`Passerelle Gravity Santé : ${cert ? "https" : "http"}://${host}:${port}`));
