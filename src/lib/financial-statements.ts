/**
 * États financiers SYSCOHADA révisé (présentation simplifiée par rubriques), construits à partir de la balance.
 * Les comptes de bilan sont cumulés depuis l'origine jusqu'à la date d'arrêté ; les comptes de gestion (6, 7, 8) sont
 * pris sur l'exercice. Le résultat de l'exercice non encore clôturé est porté au passif (rubrique CJ).
 */
export type Bal = { account: string; label: string; debit: number; credit: number; solde: number };
export type Line = { ref: string; label: string; brut?: number; amort?: number; net: number; detail?: Bal[] };

const sum = (rows: Bal[], f: (a: string) => boolean, sign: 1 | -1 = 1) => rows.filter((r) => f(r.account)).reduce((s, r) => s + sign * Number(r.solde), 0);
const pick = (rows: Bal[], f: (a: string) => boolean) => rows.filter((r) => f(r.account) && Number(r.solde) !== 0);
const p = (prefixes: string[]) => (a: string) => prefixes.some((x) => a.startsWith(x));
const TIERS_CLIENTS = (a: string) => a.startsWith("411");

/** Bilan : `bs` = balance cumulée depuis l'origine jusqu'à la date d'arrêté (écritures de clôture comprises) ;
 *  les comptes de gestion encore soldés (exercices non clôturés) forment le résultat en instance (rubrique CJ). */
export function balanceSheet(bs: Bal[]) {
  const rows = bs.map((r) => ({ ...r, solde: Number(r.solde) }));
  const class4 = rows.filter((r) => r.account.startsWith("4") && !r.account.startsWith("49"));
  const deb = (f: (a: string) => boolean) => class4.filter((r) => f(r.account) && r.solde > 0);
  const cre = (f: (a: string) => boolean) => class4.filter((r) => f(r.account) && r.solde < 0);
  const tot = (xs: Bal[], sign: 1 | -1 = 1) => xs.reduce((s, r) => s + sign * r.solde, 0);
  const resultYear = -sum(rows, p(["6", "7", "8"]));
  const actif: Line[] = [
    { ref: "AD", label: "Immobilisations incorporelles", brut: sum(rows, p(["21"])), amort: -sum(rows, p(["281", "291"])), net: 0, detail: pick(rows, p(["21", "281"])) },
    { ref: "AI", label: "Immobilisations corporelles", brut: sum(rows, p(["22", "23", "24", "25"])), amort: -sum(rows, p(["282", "283", "284", "285", "292", "293", "294"])), net: 0, detail: pick(rows, p(["22", "23", "24", "25", "282", "283", "284", "285"])) },
    { ref: "AQ", label: "Immobilisations financières", brut: sum(rows, p(["26", "27"])), amort: -sum(rows, p(["296", "297"])), net: 0, detail: pick(rows, p(["26", "27"])) },
    { ref: "BB", label: "Stocks et encours", brut: sum(rows, p(["31", "32", "33", "34", "35", "36", "37", "38"])), amort: -sum(rows, p(["39"])), net: 0, detail: pick(rows, p(["3"])) },
    { ref: "BH", label: "Clients (patients, organismes, État)", brut: tot(deb(TIERS_CLIENTS)), amort: -sum(rows, p(["491"])), net: 0, detail: [...deb(TIERS_CLIENTS), ...pick(rows, p(["491"]))] },
    { ref: "BI", label: "Autres créances", brut: tot(deb((a) => !TIERS_CLIENTS(a))), amort: 0, net: 0, detail: deb((a) => !TIERS_CLIENTS(a)) },
    { ref: "BS", label: "Trésorerie – actif (banques, monnaie électronique, caisse)", brut: tot(rows.filter((r) => r.account.startsWith("5") && r.solde > 0)), amort: 0, net: 0, detail: rows.filter((r) => r.account.startsWith("5") && r.solde > 0) },
  ].map((l) => ({ ...l, net: (l.brut ?? 0) - (l.amort ?? 0) }));
  const passif: Line[] = [
    { ref: "CA", label: "Capital et dotation", net: -sum(rows, (a) => a.startsWith("10") && !a.startsWith("106")), detail: pick(rows, (a) => a.startsWith("10") && !a.startsWith("106")) },
    { ref: "CD", label: "Réserves", net: -sum(rows, p(["106", "11"])), detail: pick(rows, p(["106", "11"])) },
    { ref: "CH", label: "Report à nouveau", net: -sum(rows, p(["12"])), detail: pick(rows, p(["12"])) },
    { ref: "CJ", label: "Résultat net (exercices clôturés non affectés et exercice en cours)", net: -sum(rows, p(["13"])) + resultYear, detail: pick(rows, p(["13"])) },
    { ref: "CL", label: "Subventions d'investissement", net: -sum(rows, p(["14"])), detail: pick(rows, p(["14"])) },
    { ref: "DA", label: "Emprunts et dettes financières", net: -sum(rows, p(["16", "17", "18"])), detail: pick(rows, p(["16", "17", "18"])) },
    { ref: "DB", label: "Provisions pour risques et charges", net: -sum(rows, p(["19"])), detail: pick(rows, p(["19"])) },
    { ref: "DH", label: "Fournisseurs", net: tot(cre(p(["40"])), -1), detail: cre(p(["40"])) },
    { ref: "DI", label: "Clients, avances reçues", net: tot(cre(p(["41"])), -1), detail: cre(p(["41"])) },
    { ref: "DJ", label: "Dettes fiscales et sociales", net: tot(cre(p(["42", "43", "44"])), -1), detail: cre(p(["42", "43", "44"])) },
    { ref: "DK", label: "Autres dettes", net: tot(cre(p(["45", "46", "47", "48"])), -1), detail: cre(p(["45", "46", "47", "48"])) },
    { ref: "DR", label: "Trésorerie – passif (découverts)", net: -tot(rows.filter((r) => r.account.startsWith("5") && r.solde < 0)), detail: rows.filter((r) => r.account.startsWith("5") && r.solde < 0) },
  ];
  const totalActif = actif.reduce((s, l) => s + l.net, 0);
  const totalPassif = passif.reduce((s, l) => s + l.net, 0);
  return { actif, passif, totalActif, totalPassif, resultYear, balanced: Math.abs(totalActif - totalPassif) < 1 };
}

/** Compte de résultat avec soldes intermédiaires de gestion (SYSCOHADA révisé). */
export function incomeStatement(pl: Bal[]) {
  const rows = pl.map((r) => ({ ...r, solde: Number(r.solde) }));
  const prod = (f: (a: string) => boolean) => -sum(rows, f);   // produits : solde créditeur
  const chg = (f: (a: string) => boolean) => sum(rows, f);     // charges : solde débiteur
  const ventesMarch = prod(p(["701"])), achatsMarch = chg(p(["601"])), varMarch = chg(p(["6031"]));
  const XA = ventesMarch - achatsMarch - varMarch;
  const services = prod((a) => a.startsWith("70") && !a.startsWith("701"));
  const XB = ventesMarch + services;
  const subvExpl = prod(p(["71"])), autresProd = prod((a) => a.startsWith("72") || a.startsWith("73") || (a.startsWith("75") && !a.startsWith("759")));
  const achatsMat = chg((a) => a.startsWith("60") && !a.startsWith("601") && !a.startsWith("6031"));
  const transports = chg(p(["61"])), services_ext = chg(p(["62", "63"])), impots = chg(p(["64"])), autresChg = chg((a) => a.startsWith("65") && !a.startsWith("659"));
  const XC = XB + subvExpl + autresProd - achatsMarch - varMarch - achatsMat - transports - services_ext - impots - autresChg;
  const personnel = chg(p(["66"]));
  const XD = XC - personnel;
  const reprises = prod(p(["759", "78", "791", "798", "799"])), dotations = chg(p(["659", "681", "691"]));
  const XE = XD + reprises - dotations;
  const prodFin = prod(p(["77", "797"])), chgFin = chg(p(["67", "697"]));
  const XF = prodFin - chgFin;
  const XG = XE + XF;
  const prodHao = prod(p(["82", "84", "86", "88"])), chgHao = chg(p(["81", "83", "85"]));
  const XH = prodHao - chgHao;
  const impotsRes = chg(p(["87", "89"]));
  const XI = XG + XH - impotsRes;
  const check = -sum(rows, p(["6", "7", "8"]));
  const lines: { ref?: string; label: string; value: number; total?: boolean }[] = [
    { label: "Ventes de médicaments (marchandises)", value: ventesMarch }, { label: "Achats de médicaments", value: -achatsMarch }, { label: "Variation des stocks de médicaments", value: -varMarch },
    { ref: "XA", label: "Marge commerciale", value: XA, total: true },
    { label: "Prestations de soins (consultations, séjours, actes, examens), nettes des remises", value: services },
    { ref: "XB", label: "Chiffre d'affaires", value: XB, total: true },
    { label: "Subventions d'exploitation", value: subvExpl }, { label: "Autres produits", value: autresProd },
    { label: "Achats de consommables, fournitures et énergie (variation de stock comprise)", value: -achatsMat }, { label: "Transports", value: -transports },
    { label: "Services extérieurs (loyers, maintenance, assurances, honoraires…)", value: -services_ext }, { label: "Impôts et taxes", value: -impots }, { label: "Autres charges", value: -autresChg },
    { ref: "XC", label: "Valeur ajoutée", value: XC, total: true },
    { label: "Charges de personnel", value: -personnel },
    { ref: "XD", label: "Excédent brut d'exploitation", value: XD, total: true },
    { label: "Reprises de dépréciations et de provisions", value: reprises }, { label: "Dotations aux amortissements, dépréciations et provisions", value: -dotations },
    { ref: "XE", label: "Résultat d'exploitation", value: XE, total: true },
    { label: "Produits financiers", value: prodFin }, { label: "Frais financiers", value: -chgFin },
    { ref: "XF", label: "Résultat financier", value: XF, total: true },
    { ref: "XG", label: "Résultat des activités ordinaires", value: XG, total: true },
    { label: "Produits hors activités ordinaires (cessions, reprises de subventions)", value: prodHao }, { label: "Charges hors activités ordinaires (valeur des biens cédés)", value: -chgHao },
    { ref: "XH", label: "Résultat hors activités ordinaires", value: XH, total: true },
    { label: "Impôts sur le résultat", value: -impotsRes },
    { ref: "XI", label: "Résultat net", value: XI, total: true },
  ];
  return { lines, XA, XB, XC, XD, XE, XF, XG, XH, XI, consistent: Math.abs(XI - check) < 1, cafg: XI + dotations - reprises + chgHao - prod(p(["82"])) - prod(p(["865"])) };
}
