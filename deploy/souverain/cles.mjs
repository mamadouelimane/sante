// Génère les secrets d'un serveur Gravity Santé : secret JWT, clés « anon » et « service » (JWT HS256 de 10 ans),
// mots de passe de la base et secret des tâches planifiées. Sortie : lignes VARIABLE=valeur.
import { createHmac, randomBytes } from "node:crypto";
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const secret = process.argv[2] || randomBytes(32).toString("hex");
const jwt = (role) => {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role, iss: "gravity-sante", iat: now, exp: now + 10 * 365 * 86400 })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};
const pw = () => randomBytes(18).toString("base64url");
console.log([`JWT_SECRET=${secret}`, `ANON_KEY=${jwt("anon")}`, `SERVICE_KEY=${jwt("service_role")}`, `MDP_AUTHENTICATOR=${pw()}`, `MDP_AUTH=${pw()}`, `CRON_SECRET=${pw()}`].join("\n"));
