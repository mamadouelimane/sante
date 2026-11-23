// Recherche en langage courant : le service d'IA traduit la question en un indicateur d'un catalogue fermé
// (jamais de requête libre sur la base) ; l'application calcule ensuite avec les droits de l'utilisateur.
import type { SupabaseClient } from "@supabase/supabase-js";

export const SEARCH_ROLES = ["admin", "direction", "qualite", "comptable"] as const;
export type Grain = "jour" | "semaine" | "mois" | null;
export type Plan = { intent: string; du: string; au: string; par: Grain; filtre: string | null };
export type Answer = { title: string; headline: string; rows?: [string, string][]; href: string; note?: string };
type Intent = { label: string; hint: string; href: string; finance?: boolean; run: (db: SupabaseClient, p: Plan) => Promise<Answer> };

const fr = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("fr-FR");
const per = (p: Plan) => (p.du === p.au ? `le ${fr(p.du)}` : `du ${fr(p.du)} au ${fr(p.au)}`);
const end = (d: string) => `${d}T23:59:59.999`;
const n = (x: number) => x.toLocaleString("fr-FR");
const MAXROWS = 20000;

function bucket(iso: string, g: Exclude<Grain, null>) {
  const d = new Date(iso);
  if (g === "jour") return d.toISOString().slice(0, 10);
  if (g === "mois") return d.toISOString().slice(0, 7);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return `sem. du ${t.toISOString().slice(0, 10)}`;
}
function series(dates: string[], g: Grain): [string, string][] | undefined {
  if (!g) return undefined;
  const m = new Map<string, number>();
  for (const d of dates) m.set(bucket(d, g), (m.get(bucket(d, g)) ?? 0) + 1);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, n(v)]);
}
const countBy = <T,>(rows: T[], key: (r: T) => string) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

async function dated(db: SupabaseClient, table: string, col: string, p: Plan, extra = "") {
  const { data } = await db.from(table).select(`${col}${extra ? `, ${extra}` : ""}`).gte(col, p.du).lte(col, col.endsWith("_date") ? p.au : end(p.au)).limit(MAXROWS);
  return (data ?? []) as unknown as Record<string, unknown>[];
}

export const INTENTS: Record<string, Intent> = {
  consultations: { label: "Consultations", hint: "nombre de consultations, par service possible", href: "/opd", run: async (db, p) => {
    const rows = await dated(db, "opd_visits", "visit_date", p, "status, dept:departments(name)");
    const f = p.filtre?.toLowerCase();
    const r = rows.filter((x) => x.status !== "annulee" && (!f || String((x.dept as { name?: string } | null)?.name ?? "").toLowerCase().includes(f)));
    return { title: `Consultations ${per(p)}${f ? ` — service « ${p.filtre} »` : ""}`, headline: `${n(r.length)} consultation(s)`, href: "/opd",
      rows: series(r.map((x) => String(x.visit_date)), p.par) ?? countBy(r, (x) => (x.dept as { name?: string } | null)?.name ?? "Sans service").slice(0, 12).map(([k, v]) => [k, n(v)]) };
  } },
  hospitalisations: { label: "Hospitalisations", hint: "admissions et durée moyenne de séjour", href: "/admissions", run: async (db, p) => {
    const r = await dated(db, "admissions", "admitted_at", p, "discharged_at");
    const out = r.filter((x) => x.discharged_at);
    const dms = out.length ? out.reduce((s, x) => s + (new Date(String(x.discharged_at)).getTime() - new Date(String(x.admitted_at)).getTime()) / 864e5, 0) / out.length : null;
    return { title: `Hospitalisations ${per(p)}`, headline: `${n(r.length)} admission(s)${dms !== null ? ` · durée moyenne de séjour ${dms.toFixed(1).replace(".", ",")} jour(s)` : ""}`, href: "/admissions",
      rows: series(r.map((x) => String(x.admitted_at)), p.par) };
  } },
  urgences: { label: "Urgences", hint: "passages aux urgences par niveau de tri", href: "/urgences", run: async (db, p) => {
    const r = await dated(db, "er_visits", "arrived_at", p, "triage");
    return { title: `Passages aux urgences ${per(p)}`, headline: `${n(r.length)} passage(s)`, href: "/urgences",
      rows: series(r.map((x) => String(x.arrived_at)), p.par) ?? countBy(r, (x) => (x.triage ? `Tri ${String(x.triage).toUpperCase()}` : "Non trié")).map(([k, v]) => [k, n(v)]) };
  } },
  accouchements: { label: "Accouchements", hint: "accouchements et taux de césarienne", href: "/maternite", run: async (db, p) => {
    const r = await dated(db, "deliveries", "delivered_at", p, "mode");
    const ces = r.filter((x) => String(x.mode ?? "").includes("cesar")).length;
    return { title: `Accouchements ${per(p)}`, headline: `${n(r.length)} accouchement(s)${r.length ? ` · césariennes ${Math.round((ces / r.length) * 100)} %` : ""}`, href: "/maternite",
      rows: series(r.map((x) => String(x.delivered_at)), p.par) };
  } },
  recettes: { label: "Recettes encaissées", hint: "montants encaissés par mode de paiement", href: "/caisse", finance: true, run: async (db, p) => {
    const r = (await dated(db, "payments", "paid_at", p, "amount, method")).filter((x) => !["avoir", "caution"].includes(String(x.method)));
    const total = r.reduce((s, x) => s + Number(x.amount ?? 0), 0);
    const by = new Map<string, number>();
    for (const x of r) by.set(String(x.method), (by.get(String(x.method)) ?? 0) + Number(x.amount ?? 0));
    const M: Record<string, string> = { especes: "Espèces", wave: "Wave", orange_money: "Orange Money", carte: "Carte" };
    return { title: `Recettes encaissées ${per(p)}`, headline: `${n(Math.round(total))} FCFA`, href: "/caisse", note: "Hors cautions et avoirs.",
      rows: [...by.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [M[k] ?? k, `${n(Math.round(v))} FCFA`]) };
  } },
  diagnostics: { label: "Diagnostics les plus fréquents", hint: "maladies les plus diagnostiquées (CIM-10)", href: "/diagnostics", run: async (db, p) => {
    const { data } = await db.from("diagnoses").select("code, label").neq("status", "errone").gte("created_at", p.du).lte("created_at", end(p.au)).limit(MAXROWS);
    const top = countBy(data ?? [], (x) => `${x.code} ${x.label}`).slice(0, 10);
    return { title: `Diagnostics les plus fréquents ${per(p)}`, headline: top.length ? `1er : ${top[0][0]} (${n(top[0][1])})` : "Aucun diagnostic codé", href: "/diagnostics", rows: top.map(([k, v]) => [k, n(v)]) };
  } },
  occupation: { label: "Occupation des lits", hint: "lits occupés, libres, en nettoyage (maintenant)", href: "/lits", run: async (db) => {
    const { data } = await db.from("beds").select("status").limit(MAXROWS);
    const b = data ?? [];
    const S: Record<string, string> = { occupe: "Occupés", libre: "Libres", nettoyage: "En nettoyage", bloque: "Bloqués" };
    const usable = b.filter((x) => x.status !== "bloque").length;
    const occ = b.filter((x) => x.status === "occupe").length;
    return { title: "Occupation des lits (en ce moment)", headline: usable ? `${Math.round((occ / usable) * 100)} % d'occupation (${n(occ)} sur ${n(usable)} lits)` : "Aucun lit déclaré", href: "/lits",
      rows: countBy(b, (x) => S[x.status] ?? x.status).map(([k, v]) => [k, n(v)]) };
  } },
  ruptures: { label: "Médicaments en rupture", hint: "médicaments sans stock utilisable (maintenant)", href: "/pharmacie", run: async (db) => {
    const today = new Date().toISOString().slice(0, 10);
    const [{ data: drugs }, { data: lots }] = await Promise.all([
      db.from("drugs").select("id, name").eq("active", true).limit(5000),
      db.from("stock_lots").select("drug_id, quantity").gt("quantity", 0).gte("expiry", today).limit(MAXROWS),
    ]);
    const has = new Set((lots ?? []).map((l) => l.drug_id));
    const out = (drugs ?? []).filter((d) => !has.has(d.id));
    return { title: "Médicaments en rupture (en ce moment)", headline: `${n(out.length)} médicament(s) sans stock utilisable`, href: "/pharmacie", rows: out.slice(0, 30).map((d) => [d.name, "rupture"]), note: "Les lots périmés ne comptent pas." };
  } },
  chirurgie: { label: "Interventions chirurgicales", hint: "interventions réalisées au bloc", href: "/bloc", run: async (db, p) => {
    const r = (await dated(db, "surgeries", "scheduled_at", p, "status, urgency")).filter((x) => x.status === "terminee" || x.status === "realisee");
    return { title: `Interventions réalisées ${per(p)}`, headline: `${n(r.length)} intervention(s)`, href: "/bloc", rows: series(r.map((x) => String(x.scheduled_at)), p.par) };
  } },
  laboratoire: { label: "Examens de laboratoire", hint: "demandes d'analyses", href: "/labo", run: async (db, p) => {
    const r = await dated(db, "lab_orders", "created_at", p);
    return { title: `Demandes d'analyses ${per(p)}`, headline: `${n(r.length)} demande(s)`, href: "/labo", rows: series(r.map((x) => String(x.created_at)), p.par) };
  } },
  imagerie: { label: "Examens d'imagerie", hint: "demandes d'imagerie par modalité", href: "/imagerie", run: async (db, p) => {
    const r = await dated(db, "imaging_orders", "created_at", p, "modality");
    return { title: `Examens d'imagerie ${per(p)}`, headline: `${n(r.length)} examen(s)`, href: "/imagerie", rows: series(r.map((x) => String(x.created_at)), p.par) ?? countBy(r, (x) => String(x.modality)).map(([k, v]) => [k, n(v)]) };
  } },
  nouveaux_patients: { label: "Nouveaux patients", hint: "dossiers créés", href: "/patients", run: async (db, p) => {
    const r = await dated(db, "patients", "created_at", p);
    return { title: `Nouveaux dossiers patients ${per(p)}`, headline: `${n(r.length)} nouveau(x) patient(s)`, href: "/patients", rows: series(r.map((x) => String(x.created_at)), p.par) };
  } },
};

export function systemPrompt(today: string) {
  return `Tu traduis la question d'un directeur d'hôpital sénégalais en une requête vers un catalogue d'indicateurs. Aujourd'hui : ${today} (semaine du lundi au dimanche).
Indicateurs possibles : ${Object.entries(INTENTS).map(([k, v]) => `${k} (${v.hint})`).join("; ")}; inconnu (si aucun ne convient).
Réponds uniquement par un objet JSON : {"intent":"…","du":"AAAA-MM-JJ","au":"AAAA-MM-JJ","par":"jour|semaine|mois|null","filtre":"nom de service ou null"}.
Sans période précisée : les 30 derniers jours. « Ce mois-ci » : du 1er du mois à aujourd'hui. « Le mois dernier » : le mois civil précédent. « par mois », « chaque semaine »… remplissent "par".
La question peut être en français ou en wolof.`;
}

/** Valide le plan rendu par le service (rien n'est exécuté s'il sort du catalogue). */
export function validatePlan(raw: unknown, today: string): Plan | { error: string } {
  const o = (raw ?? {}) as Record<string, unknown>;
  const intent = String(o.intent ?? "");
  if (!INTENTS[intent]) return { error: "inconnu" };
  const ok = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  let du = ok(o.du) ? String(o.du) : new Date(Date.parse(today) - 29 * 864e5).toISOString().slice(0, 10);
  let au = ok(o.au) ? String(o.au) : today;
  if (au > today) au = today;
  if (du > au) [du, au] = [au, du];
  if (Date.parse(au) - Date.parse(du) > 731 * 864e5) du = new Date(Date.parse(au) - 731 * 864e5).toISOString().slice(0, 10);
  const par = ["jour", "semaine", "mois"].includes(String(o.par)) ? (String(o.par) as Grain) : null;
  const filtre = typeof o.filtre === "string" && o.filtre.trim() && o.filtre !== "null" ? o.filtre.trim().slice(0, 60) : null;
  return { intent, du, au, par, filtre };
}
