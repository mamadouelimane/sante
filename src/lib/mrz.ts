// Lecture de la zone de lecture automatique (MRZ) des cartes d'identité CEDEAO (format TD1 de
// l'OACI, document 9303 : 3 lignes de 30 caractères), saisie par un lecteur de MRZ (douchette
// en mode clavier) ou recopiée. Les chiffres de contrôle sont vérifiés : une carte mal lue est
// signalée au lieu d'enregistrer une identité fausse.

export type MrzResult = {
  ok: boolean;
  errors: string[];
  documentType: string; country: string; documentNumber: string;
  birthDate: string | null; sex: "F" | "M" | null; expiryDate: string | null; nationality: string;
  lastName: string; firstName: string;
  optional1: string; optional2: string;
  /** NIN probable (suite de 13 à 17 chiffres dans les zones facultatives) : à confirmer par l'agent */
  nin: string | null;
  expired: boolean;
};

const W = [7, 3, 1];
function val(c: string) {
  if (c >= "0" && c <= "9") return c.charCodeAt(0) - 48;
  if (c >= "A" && c <= "Z") return c.charCodeAt(0) - 55;
  return 0; // « < »
}
export function checkDigit(s: string) {
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += val(s[i]) * W[i % 3];
  return String(sum % 10);
}

/** Nettoie la saisie : majuscules, sans accents ni espaces, 3 lignes de 30 caractères. */
export function normalizeMrz(raw: string): string[] {
  const clean = raw.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[«‹]/g, "<").replace(/[^A-Z0-9<\n\r]/g, "");
  let lines = clean.split(/[\r\n]+/).filter(Boolean);
  if (lines.length === 1 && lines[0].length === 90) lines = [lines[0].slice(0, 30), lines[0].slice(30, 60), lines[0].slice(60)];
  return lines.map((l) => l.padEnd(30, "<").slice(0, 30));
}

/** AAMMJJ → AAAA-MM-JJ (siècle déduit : naissance jamais dans le futur, expiration dans les 50 ans). */
function date(s: string, kind: "naissance" | "expiration"): string | null {
  if (!/^\d{6}$/.test(s)) return null;
  const yy = Number(s.slice(0, 2)), mm = Number(s.slice(2, 4)), dd = Number(s.slice(4, 6));
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const nowYY = new Date().getFullYear() % 100;
  const century = kind === "naissance" ? (yy > nowYY ? 1900 : 2000) : (yy > nowYY + 50 ? 1900 : 2000);
  const d = new Date(Date.UTC(century + yy, mm - 1, dd));
  if (d.getUTCMonth() !== mm - 1) return null;
  return d.toISOString().slice(0, 10);
}

const words = (s: string) => s.replace(/<+$/, "").split("<").filter(Boolean).join(" ");

export function parseTd1(raw: string): MrzResult {
  const errors: string[] = [];
  const lines = normalizeMrz(raw);
  const empty: MrzResult = { ok: false, errors, documentType: "", country: "", documentNumber: "", birthDate: null, sex: null, expiryDate: null, nationality: "", lastName: "", firstName: "", optional1: "", optional2: "", nin: null, expired: false };
  if (lines.length !== 3) { errors.push("La zone de lecture doit compter 3 lignes de 30 caractères (carte d'identité CEDEAO)."); return empty; }
  const [l1, l2, l3] = lines;
  if (!/^[IAC]/.test(l1)) errors.push("Ce n'est pas une carte d'identité (le document doit commencer par I, A ou C).");
  const docNum = l1.slice(5, 14), docCheck = l1[14], opt1 = l1.slice(15, 30);
  const birth = l2.slice(0, 6), birthCheck = l2[6], sex = l2[7], exp = l2.slice(8, 14), expCheck = l2[14], nat = l2.slice(15, 18), opt2 = l2.slice(18, 29), composite = l2[29];
  // numéro de document long (plus de 9 caractères) : suite dans la zone facultative, contrôle après
  let fullDoc = docNum, fullDocOk: boolean;
  if (docCheck === "<") {
    const m = /^([A-Z0-9]*?)(\d)</.exec(opt1);
    fullDoc = docNum + (m ? m[1] : "");
    fullDocOk = !!m && checkDigit(fullDoc) === m[2];
  } else fullDocOk = checkDigit(docNum) === docCheck;
  if (!fullDocOk) errors.push("Chiffre de contrôle du numéro de carte incorrect.");
  if (checkDigit(birth) !== birthCheck) errors.push("Chiffre de contrôle de la date de naissance incorrect.");
  if (checkDigit(exp) !== expCheck) errors.push("Chiffre de contrôle de la date d'expiration incorrect.");
  const compositeData = l1.slice(5, 30) + l2.slice(0, 7) + l2.slice(8, 15) + l2.slice(18, 29);
  if (checkDigit(compositeData) !== composite) errors.push("Chiffre de contrôle global incorrect : relisez la carte.");
  const [surname, given = ""] = l3.split("<<");
  const birthDate = date(birth, "naissance"), expiryDate = date(exp, "expiration");
  if (!birthDate) errors.push("Date de naissance illisible.");
  const ninMatch = (opt1 + "<" + opt2).replace(/</g, " ").match(/\d{13,17}/);
  return {
    ok: errors.length === 0, errors,
    documentType: l1.slice(0, 2).replace(/</g, ""), country: l1.slice(2, 5).replace(/</g, ""), documentNumber: fullDoc.replace(/</g, ""),
    birthDate, sex: sex === "F" ? "F" : sex === "M" ? "M" : null, expiryDate, nationality: nat.replace(/</g, ""),
    lastName: words(surname), firstName: words(l3.slice(surname.length + 2)) || words(given),
    optional1: opt1.replace(/<+$/, ""), optional2: opt2.replace(/<+$/, ""),
    nin: ninMatch ? ninMatch[0] : null,
    expired: !!expiryDate && expiryDate < new Date().toISOString().slice(0, 10),
  };
}

/** Met un nom en forme (« NDIAYE » → « Ndiaye », « MAME DIARRA » → « Mame Diarra »). */
export function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}
