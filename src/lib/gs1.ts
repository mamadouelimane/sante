// Lecture des codes GS1 DataMatrix des boîtes de médicaments (GTIN, péremption, lot, numéro de série).
// Accepte la chaîne brute d'une douchette (séparateur GS = \x1d, préfixe ]d2) ou la forme lisible « (01)…(17)…(10)…(21)… ».

export type Gs1 = { gtin: string | null; expiry: string | null; lot: string | null; serial: string | null; errors: string[] };

const GS = "\x1d";
const FIXED: Record<string, number> = { "01": 14, "17": 6, "11": 6, "15": 6 };
const VARIABLE = new Set(["10", "21", "240", "710", "711", "712", "713", "714"]);

export function gtinValid(g: string) {
  if (!/^\d{14}$/.test(g)) return false;
  const sum = [...g.slice(0, 13)].reduce((s, c, i) => s + Number(c) * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(g[13]);
}

/** AAMMJJ → AAAA-MM-JJ ; JJ = 00 signifie le dernier jour du mois. */
export function gs1Date(s: string): string | null {
  if (!/^\d{6}$/.test(s)) return null;
  const y = 2000 + Number(s.slice(0, 2)), m = Number(s.slice(2, 4)); let d = Number(s.slice(4, 6));
  if (m < 1 || m > 12) return null;
  if (d === 0) d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return dt.toISOString().slice(0, 10);
}

export function parseGs1(raw: string): Gs1 {
  const out: Gs1 = { gtin: null, expiry: null, lot: null, serial: null, errors: [] };
  let s = raw.trim();
  if (!s) { out.errors.push("Code vide"); return out; }
  // forme lisible avec parenthèses
  if (s.startsWith("(")) {
    for (const m of s.matchAll(/\((\d{2,4})\)([^(]*)/g)) assign(out, m[1], m[2].trim());
  } else {
    s = s.replace(/^\]d2|^\]C1|^\]Q3/, "").replace(/<GS>|\{GS\}|\\x1d|\|/gi, GS);
    let i = 0;
    while (i < s.length) {
      if (s[i] === GS) { i++; continue; }
      const ai = [2, 3, 4].map((n) => s.slice(i, i + n)).find((a) => a in FIXED || VARIABLE.has(a));
      if (!ai) { out.errors.push(`Identifiant d'application inconnu à la position ${i + 1}`); break; }
      i += ai.length;
      if (ai in FIXED) { assign(out, ai, s.slice(i, i + FIXED[ai])); i += FIXED[ai]; }
      else { const end = s.indexOf(GS, i); const v = end < 0 ? s.slice(i) : s.slice(i, end); assign(out, ai, v.slice(0, 20)); i = end < 0 ? s.length : end + 1; }
    }
  }
  if (!out.gtin) out.errors.push("GTIN (01) absent");
  else if (!gtinValid(out.gtin)) out.errors.push("GTIN invalide (clé de contrôle)");
  return out;
}

function assign(o: Gs1, ai: string, v: string) {
  if (ai === "01") o.gtin = v;
  else if (ai === "17") { o.expiry = gs1Date(v); if (!o.expiry) o.errors.push("Date de péremption illisible"); }
  else if (ai === "10") o.lot = v.toUpperCase();
  else if (ai === "21") o.serial = v;
}

export const VERDICT: Record<string, { label: string; tone: "ok" | "warn" | "danger" }> = {
  ok: { label: "Conforme", tone: "ok" }, perime: { label: "Périmé", tone: "danger" }, rappele: { label: "Lot rappelé", tone: "danger" },
  inconnu: { label: "Inconnu", tone: "warn" }, suspect: { label: "Suspect", tone: "danger" }, deja_recu: { label: "Doublon", tone: "danger" },
};
