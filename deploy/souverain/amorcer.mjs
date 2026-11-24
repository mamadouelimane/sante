// Premier accès d'un serveur neuf : crée l'établissement et son administrateur, et/ou un opérateur de la plateforme.
// Chaque personne reçoit un lien d'activation à usage unique (72 h) pour choisir elle-même son mot de passe.
import { createHash, randomBytes } from "node:crypto";
const { PASSERELLE, URL_PUBLIQUE, SERVICE_KEY, ETABLISSEMENT, ADMIN_NOM, ADMIN_EMAIL, OPERATEUR_EMAIL } = process.env;
const h = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" };
async function api(path, init = {}) {
  const r = await fetch(`${PASSERELLE}${path}`, { ...init, headers: { ...h, ...(init.headers ?? {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${path} : ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
const code = () => randomBytes(24).toString("base64url");
const hash = (c) => createHash("sha256").update(c).digest("hex");

if (ETABLISSEMENT && ADMIN_EMAIL) {
  const email = ADMIN_EMAIL.toLowerCase();
  const exist = await api(`/rest/v1/profiles?select=id,clinic_id&email=eq.${encodeURIComponent(email)}`);
  if (exist.length) console.log(`L'administrateur ${email} existe déjà : rien à créer.`);
  else {
    const u = await api("/auth/v1/admin/users", { method: "POST", body: JSON.stringify({ email, password: randomBytes(24).toString("base64url") + "9a", email_confirm: true }) });
    const clinic = await api("/rest/v1/rpc/platform_create_clinic", { method: "POST", body: JSON.stringify({ p_admin: u.id, p_name: ETABLISSEMENT, p_full_name: ADMIN_NOM || email }) });
    const c = code();
    await api("/rest/v1/account_activations", { method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ code_hash: hash(c), email, user_id: u.id, kind: "personnel", clinic_id: clinic, expires_at: new Date(Date.now() + 72 * 3600e3).toISOString() }) });
    console.log(`Établissement « ${ETABLISSEMENT} » créé.\nLien d'activation de l'administrateur (${email}), valable 72 h :\n  ${URL_PUBLIQUE}/compte/activation?code=${c}`);
  }
}
if (OPERATEUR_EMAIL) {
  const c = code();
  await api("/rest/v1/rpc/bootstrap_platform_operator", { method: "POST", body: JSON.stringify({ p_email: OPERATEUR_EMAIL, p_code_hash: hash(c) }) });
  console.log(`Lien d'activation de l'opérateur de la plateforme (${OPERATEUR_EMAIL}), valable 72 h :\n  ${URL_PUBLIQUE}/compte/activation?code=${c}`);
}
if (!(ETABLISSEMENT && ADMIN_EMAIL) && !OPERATEUR_EMAIL) console.log("Aucun compte demandé (ETABLISSEMENT/ADMIN_EMAIL ou OPERATEUR_EMAIL dans la configuration).");
