// Établissement de démonstration : équipes fictives des services de soins (un médecin par service, chef de service
// s'il n'y en a pas, et un(e) infirmier(e) par service qui hospitalise). Comptes sans mot de passe utilisable :
// ces agents peuplent les plannings et les équipes, ils ne se connectent pas.
import { randomBytes } from "node:crypto";

const F = ["Aminata", "Fatou", "Awa", "Khady", "Mariama", "Aïssatou", "Ndèye", "Coumba", "Seynabou", "Rokhaya", "Astou", "Dieynaba", "Binta", "Yacine", "Penda", "Adji", "Sokhna", "Maïmouna", "Oumy", "Nafissatou"];
const M = ["Moussa", "Ousmane", "Mamadou", "Ibrahima", "Cheikh", "Adama", "Abdoulaye", "Babacar", "Modou", "Alioune", "Pape", "Serigne", "Lamine", "Souleymane", "Malick", "Assane", "El Hadji", "Omar", "Boubacar", "Ismaïla"];
const L = ["Diop", "Ndiaye", "Fall", "Sow", "Ba", "Diallo", "Gueye", "Faye", "Sarr", "Mbaye", "Seck", "Cissé", "Kane", "Thiam", "Niang", "Diouf", "Sy", "Ndao", "Camara", "Badji", "Diatta", "Sène", "Touré", "Kâ", "Dème", "Wade", "Mbengue", "Samb"];
const CARE = ["clinique", "chirurgie", "mere_enfant", "critique", "ambulatoire"];
const PARAMEDIC = { KIN: "kinésithérapeute", ORP: "orthophoniste", ERG: "ergothérapeute", PSM: "psychomotricien(ne)", APP: "orthoprothésiste", DIE: "diététicien(ne)", PCL: "psychologue clinicien(ne)" };

/** Crée au plus `limit` agents ; renvoie { created, remaining }. `db` : client Supabase avec la clé de service. */
export async function seedDemoTeams(db, clinicId, { limit = 30, domain = "gravity-sante.sn" } = {}) {
  const { data: clinic } = await db.from("clinics").select("is_demo").eq("id", clinicId).single();
  if (!clinic?.is_demo) throw new Error("Réservé à l'établissement de démonstration");
  const [{ data: deps }, { data: staff }, { data: wards }] = await Promise.all([
    db.from("departments").select("id, code, name, kind, head_id, active").eq("clinic_id", clinicId).not("code", "is", null),
    db.from("profiles").select("id, role, department_id").eq("clinic_id", clinicId).eq("active", true),
    db.from("wards").select("department_id").eq("clinic_id", clinicId),
  ]);
  const hasWard = new Set((wards ?? []).map((w) => w.department_id));
  const todo = [];
  for (const d of (deps ?? []).filter((x) => x.active && CARE.includes(x.kind))) {
    const team = (staff ?? []).filter((p) => p.department_id === d.id);
    if (PARAMEDIC[d.code]) { if (!team.length) todo.push({ d, role: "medecin" }); continue; }
    if (!team.some((p) => p.role === "medecin")) todo.push({ d, role: "medecin" });
    if (hasWard.has(d.id) && !team.some((p) => p.role === "infirmier")) todo.push({ d, role: "infirmier" });
  }
  let n = 0;
  const used = new Set();
  for (const t of todo.slice(0, limit)) {
    const code = t.d.code.toLowerCase();
    const seed = [...t.d.code].reduce((s, c) => s + c.charCodeAt(0), 0) + (t.role === "infirmier" ? 7 : 0);
    const female = seed % 2 === 0;
    const first = (female ? F : M)[seed % 20], last = L[(seed * 7) % L.length];
    const para = PARAMEDIC[t.d.code];
    const full = t.role === "medecin" ? (para ? `${first} ${last} (${para})` : `Dr ${first} ${last}`) : `${first} ${last} (${female ? "infirmière" : "infirmier"})`;
    let email = `demo.${t.role === "medecin" ? "dr" : "inf"}.${code}@${domain}`;
    if (used.has(email)) email = email.replace("@", `.${n}@`);
    used.add(email);
    let id;
    const { data: u, error } = await db.auth.admin.createUser({ email, password: `${randomBytes(24).toString("base64url")}9a`, email_confirm: true });
    if (error) {
      // compte déjà créé lors d'un passage précédent : on le réutilise
      const { data: p } = await db.from("profiles").select("id").eq("email", email).maybeSingle();
      if (!p) continue;
      id = p.id;
      await db.from("profiles").update({ department_id: t.d.id, active: true }).eq("id", id);
    } else {
      id = u.user.id;
      const { error: e2 } = await db.from("profiles").insert({ id, clinic_id: clinicId, email, full_name: full, role: para ? "infirmier" : t.role, department_id: t.d.id });
      if (e2) { await db.auth.admin.deleteUser(id); continue; }
    }
    if (t.role === "medecin" && !t.d.head_id) await db.from("departments").update({ head_id: id }).eq("id", t.d.id);
    n++;
  }
  return { created: n, remaining: Math.max(0, todo.length - n) };
}
