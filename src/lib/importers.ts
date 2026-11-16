import { headKey, parseCsv, parseDate } from "@/lib/csv";
import { nameKey } from "@/lib/name-key";

export type Kind = "patients" | "actes" | "medicaments";
export type Parsed = { line: number; data: Record<string, unknown>; errors: string[]; duplicate?: string };

export const KINDS: Record<Kind, { label: string; columns: [string, string][]; example: string[] }> = {
  patients: {
    label: "Patients",
    columns: [["ancien_numero", "N° de dossier dans l'ancien logiciel"], ["nom", "Nom *"], ["prenom", "Prénom(s) *"], ["sexe", "F ou M"], ["date_naissance", "JJ/MM/AAAA"],
      ["telephone", ""], ["adresse", ""], ["nin", "N° d'identification nationale"], ["groupe_sanguin", "A+, O-…"], ["allergies", "séparées par des virgules"], ["antecedents", "séparés par des virgules"], ["contact_urgence", ""], ["assurance", "texte libre"]],
    example: ["D-2019-0042", "Diop", "Awa", "F", "12/03/1987", "77 123 45 67", "Grand Yoff, Dakar", "", "O+", "pénicilline", "drépanocytose", "Moussa Diop 77 000 00 00", "IPM Sonatel"],
  },
  actes: {
    label: "Actes et tarifs",
    columns: [["libelle", "Nom de l'acte *"], ["prix", "Tarif en FCFA *"]],
    example: ["Consultation de médecine générale", "5000"],
  },
  medicaments: {
    label: "Médicaments",
    columns: [["dci", "Dénomination commune *"], ["nom_commercial", ""], ["forme", "comprimé, sirop, injectable…"], ["dosage", "500 mg"], ["unite", "comprimé, flacon…"], ["code_atc", ""], ["prix", "Prix unitaire FCFA"], ["seuil_alerte", "Stock minimum"], ["essentiel", "oui / non"], ["haut_risque", "oui / non"]],
    example: ["Paracétamol", "Doliprane", "comprimé", "500 mg", "comprimé", "N02BE01", "25", "200", "oui", "non"],
  },
};

const ALIASES: Record<string, string> = {
  numero_dossier: "ancien_numero", dossier: "ancien_numero", n_dossier: "ancien_numero", numero: "ancien_numero", matricule: "ancien_numero",
  prenoms: "prenom", nom_de_famille: "nom", date_de_naissance: "date_naissance", naissance: "date_naissance", ne_le: "date_naissance",
  tel: "telephone", telephone_portable: "telephone", portable: "telephone", cni: "nin", groupe: "groupe_sanguin", gs: "groupe_sanguin",
  antecedents_medicaux: "antecedents", personne_a_prevenir: "contact_urgence", assureur: "assurance", ipm: "assurance",
  acte: "libelle", nom_acte: "libelle", designation: "libelle", tarif: "prix", montant: "prix",
  denomination: "dci", nom: "nom", specialite: "nom_commercial", atc: "code_atc", seuil: "seuil_alerte", stock_minimum: "seuil_alerte",
};

const yes = (s: string) => /^(o|oui|y|yes|1|x|vrai)$/i.test(s.trim());
const list = (s: string) => s.split(/[,|/]/).map((x) => x.trim()).filter(Boolean);
const int = (s: string) => { const n = Number(s.replace(/\s|fcfa|f$/gi, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n) : NaN; };

export type Existing = { id: string; file_number: string; first_key: string; last_key: string; birth_date: string | null; phone: string | null; nin: string | null; legacy_number: string | null };
const phoneKey = (s: unknown) => String(s ?? "").replace(/\D/g, "").slice(-9);

function score(a: { first: string; last: string; birth: string | null; phone: string | null; nin: string | null }, b: Existing) {
  if (a.nin && a.nin === b.nin) return 100;
  const fa = nameKey(a.first), la = nameKey(a.last);
  let s = la === b.last_key && fa === b.first_key ? 60 : la === b.first_key && fa === b.last_key ? 50 : la === b.last_key ? 25 : fa === b.first_key ? 15 : 0;
  if (a.birth && b.birth_date) s += a.birth === b.birth_date ? 30 : a.birth.slice(0, 4) === b.birth_date.slice(0, 4) ? 10 : -20;
  if (phoneKey(a.phone) && phoneKey(a.phone) === phoneKey(b.phone)) s += 25;
  return Math.max(0, Math.min(s, 99));
}

export function analyse(kind: Kind, text: string, existing: { patients?: Existing[]; names?: Set<string> } = {}): { rows: Parsed[]; headerError?: string } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], headerError: "Le fichier est vide ou ne contient que l'en-tête." };
  if (table.length > 5001) return { rows: [], headerError: "5 000 lignes au maximum par fichier : découpez-le." };
  const head = table[0].map((h) => { const k = headKey(h); return ALIASES[k] && !(kind === "medicaments" && k === "nom") ? ALIASES[k] : kind === "medicaments" && k === "nom" ? "nom_commercial" : k; });
  const known = new Set(KINDS[kind].columns.map(([c]) => c));
  const required = KINDS[kind].columns.filter(([, h]) => h.endsWith("*")).map(([c]) => c);
  const missing = required.filter((c) => !head.includes(c));
  if (missing.length) return { rows: [], headerError: `Colonnes obligatoires absentes : ${missing.join(", ")}. Colonnes trouvées : ${head.filter(Boolean).join(", ")}.` };
  if (!head.some((h) => known.has(h))) return { rows: [], headerError: "Aucune colonne reconnue : utilisez le modèle." };

  const seenInFile = new Map<string, number>();
  // index des dossiers existants pour ne comparer qu'aux candidats plausibles
  const idx = new Map<string, Existing[]>();
  const put = (k: string, e: Existing) => { if (!k) return; const a = idx.get(k); if (a) a.push(e); else idx.set(k, [e]); };
  for (const e of existing.patients ?? []) {
    put(`l:${e.last_key}`, e); put(`f:${e.first_key}`, e); put(`p:${phoneKey(e.phone)}`, e);
    if (e.nin) put(`n:${e.nin}`, e);
    if (e.legacy_number) put(`o:${e.legacy_number}`, e);
  }
  const rows: Parsed[] = table.slice(1).map((cells, i) => {
    const v = Object.fromEntries(head.map((h, j) => [h, cells[j] ?? ""])) as Record<string, string>;
    const errors: string[] = [];
    const line = i + 2;
    if (kind === "patients") {
      const sexRaw = (v.sexe ?? "").trim().toUpperCase();
      const sex = /^(F|FEMME|FEMININ|FÉMININ)$/.test(sexRaw) ? "F" : /^(M|H|HOMME|MASCULIN)$/.test(sexRaw) ? "M" : null;
      if (sexRaw && !sex) errors.push(`sexe « ${v.sexe} » non reconnu`);
      const birth = parseDate(v.date_naissance ?? "");
      if (v.date_naissance && !birth) errors.push(`date de naissance « ${v.date_naissance} » invalide`);
      if (!v.nom) errors.push("nom manquant");
      if (!v.prenom) errors.push("prénom manquant");
      const nin = (v.nin ?? "").replace(/\s/g, "") || null;
      const bg = (v.groupe_sanguin ?? "").toUpperCase().replace(/\s/g, "") || null;
      if (bg && !/^(A|B|AB|O)[+-]$/.test(bg)) errors.push(`groupe sanguin « ${v.groupe_sanguin} » invalide`);
      const data = {
        legacy_number: v.ancien_numero || null, last_name: v.nom, first_name: v.prenom, sex, birth_date: birth, phone: v.telephone || null,
        address: v.adresse || null, nin, blood_group: bg, allergies: list(v.allergies ?? ""), conditions: list(v.antecedents ?? ""),
        emergency_contact: v.contact_urgence || null, insurance: v.assurance || null,
      };
      let duplicate: string | undefined;
      const fileKey = `${nameKey(v.prenom)}|${nameKey(v.nom)}|${birth ?? ""}`;
      if (seenInFile.has(fileKey)) duplicate = `même personne que la ligne ${seenInFile.get(fileKey)}`;
      else seenInFile.set(fileKey, line);
      const fa = nameKey(v.prenom), la = nameKey(v.nom), pk = phoneKey(data.phone);
      const cands = new Set([...(idx.get(`l:${la}`) ?? []), ...(idx.get(`l:${fa}`) ?? []), ...(idx.get(`f:${fa}`) ?? []),
        ...(pk ? idx.get(`p:${pk}`) ?? [] : []), ...(nin ? idx.get(`n:${nin}`) ?? [] : []), ...(data.legacy_number ? idx.get(`o:${data.legacy_number}`) ?? [] : [])]);
      for (const e of cands) {
        if (duplicate) break;
        if (data.legacy_number && e.legacy_number === data.legacy_number) { duplicate = `ancien n° déjà importé (dossier ${e.file_number})`; break; }
        const s = score({ first: v.prenom, last: v.nom, birth, phone: data.phone, nin }, e);
        if (s >= 80) duplicate = `ressemble au dossier ${e.file_number} (${s} %)`;
      }
      return { line, data, errors, duplicate };
    }
    if (kind === "actes") {
      const price = int(v.prix ?? "");
      if (!v.libelle) errors.push("libellé manquant");
      if (!Number.isFinite(price) || price < 0) errors.push(`tarif « ${v.prix} » invalide`);
      const dup = existing.names?.has(v.libelle?.toLowerCase()) ? "acte déjà au catalogue" : undefined;
      return { line, data: { name: v.libelle, price }, errors, duplicate: dup };
    }
    const price = v.prix ? int(v.prix) : 0;
    const seuil = v.seuil_alerte ? int(v.seuil_alerte) : 0;
    if (!v.dci) errors.push("DCI manquante");
    if (!Number.isFinite(price) || price < 0) errors.push(`prix « ${v.prix} » invalide`);
    if (!Number.isFinite(seuil) || seuil < 0) errors.push(`seuil « ${v.seuil_alerte} » invalide`);
    const data = { dci: v.dci, name: v.nom_commercial || null, form: v.forme || "comprimé", strength: v.dosage || null, unit: v.unite || "unité",
      atc: v.code_atc || null, price, reorder_level: seuil, essential: v.essentiel ? yes(v.essentiel) : true, high_risk: v.haut_risque ? yes(v.haut_risque) : false };
    const key = `${String(v.dci).toLowerCase()}|${data.form.toLowerCase()}|${(data.strength ?? "").toLowerCase()}`;
    const dup = existing.names?.has(key) ? "déjà au catalogue" : undefined;
    return { line, data, errors, duplicate: dup };
  });
  return { rows };
}
