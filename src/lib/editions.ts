// Éditions comptables : chaque édition produit un tableau (colonnes, lignes, sous-totaux) affiché à l'écran,
// imprimable et exportable vers Excel (CSV « ; »). Les données viennent des écritures validées, sauf le brouillard.
import { CLASSES, JOURNALS, TIERS_KIND } from "./accounting";

export type Cell = string | number | null;
export type EditionRow = { cells: Cell[]; kind?: "total" | "subtotal" | "head" };
export type EditionResult = { title: string; columns: string[]; numeric: number[]; rows: EditionRow[]; note?: string; truncated?: boolean };
export type EditionParams = { du: string; au: string; journal?: string; type?: string; compte?: string };

export const EDITIONS: Record<string, { label: string; summary: string; params: ("journal" | "type" | "compte")[] }> = {
  journal: { label: "Journal", summary: "Détail des écritures validées d'un journal ou de tous, avec totaux", params: ["journal"] },
  centralisateur: { label: "Journal centralisateur", summary: "Totaux débit et crédit de chaque journal, mois par mois", params: [] },
  brouillard: { label: "Brouillard", summary: "Écritures saisies mais pas encore validées", params: ["journal"] },
  balance: { label: "Balance générale (six colonnes)", summary: "À-nouveaux, mouvements de la période et soldes, par compte et par classe", params: [] },
  grand_livre: { label: "Grand livre général", summary: "Mouvements de chaque compte avec solde progressif", params: ["compte"] },
  balance_tiers: { label: "Balance des tiers", summary: "Solde d'ouverture, mouvements et solde de chaque tiers d'un type", params: ["type"] },
  grand_livre_tiers: { label: "Grand livre des tiers", summary: "Mouvements de chaque tiers d'un type avec sous-totaux", params: ["type"] },
};

const n = (v: unknown) => Number(v ?? 0);
type EditionPage = { data: unknown[] | null; error: unknown };

async function readEditionRows(query: { range: (from: number, to: number) => PromiseLike<EditionPage> }) {
  const rows: unknown[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error || !data) throw new Error("Impossible de charger une édition comptable complète.", { cause: error });
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = any;

async function journalNames(db: DB) {
  const data = await readEditionRows(db.from("account_journals").select("code, label").order("code"));
  return new Map<string, string>([...Object.entries(JOURNALS), ...((data ?? []) as { code: string; label: string }[]).map((j) => [j.code, j.label] as [string, string])]);
}

type Line = { account: string; label: string | null; debit: number; credit: number; partner: string | null; entry: { number: string | null; journal: string; entry_date: string; label: string } };

async function entries(db: DB, p: EditionParams, status: "validee" | "brouillon"): Promise<EditionResult> {
  const names = await journalNames(db);
  let q = db.from("journal_entries").select("id, number, journal, entry_date, label, entry_lines(account, label, debit, credit, partner)")
    .eq("status", status).gte("entry_date", p.du).lte("entry_date", p.au).order("journal").order("entry_date").order("number").order("id");
  if (p.journal) q = q.eq("journal", p.journal);
  const data = await readEditionRows(q);
  const es = (data ?? []) as { id: string; number: string | null; journal: string; entry_date: string; label: string; entry_lines: { account: string; label: string | null; debit: number; credit: number; partner: string | null }[] }[];
  const rows: EditionRow[] = [];
  let cur = "", jd = 0, jc = 0, td = 0, tc = 0;
  const close = () => { if (cur) rows.push({ kind: "subtotal", cells: [`Total ${cur}`, "", "", "", "", jd, jc] }); };
  for (const e of es) {
    if (e.journal !== cur) { close(); cur = e.journal; jd = 0; jc = 0; rows.push({ kind: "head", cells: [`${e.journal} — ${names.get(e.journal) ?? ""}`, "", "", "", "", null, null] }); }
    e.entry_lines.forEach((l, i) => {
      rows.push({ cells: [i === 0 ? e.entry_date : "", i === 0 ? (e.number ?? "brouillard") : "", l.account, l.partner ?? "", l.label ?? e.label, n(l.debit), n(l.credit)] });
      jd += n(l.debit); jc += n(l.credit); td += n(l.debit); tc += n(l.credit);
    });
  }
  close();
  if (es.length) rows.push({ kind: "total", cells: ["Total général", "", "", "", "", td, tc] });
  return { title: status === "validee" ? `Journal${p.journal ? ` ${p.journal}` : "x"}` : "Brouillard", columns: ["Date", "N° d'écriture", "Compte", "Tiers", "Libellé", "Débit", "Crédit"], numeric: [5, 6], rows };
}

async function centralizer(db: DB, p: EditionParams): Promise<EditionResult> {
  const names = await journalNames(db);
  const data = await readEditionRows(db.rpc("journal_centralizer", { p_du: p.du, p_au: p.au }).order("journal").order("month"));
  const rs = (data ?? []) as { journal: string; month: string; entries: number; debit: number; credit: number }[];
  const rows: EditionRow[] = [];
  let cur = "", e = 0, d = 0, c = 0, TE = 0, TD = 0, TC = 0;
  const close = () => { if (cur) rows.push({ kind: "subtotal", cells: [`Total ${cur}`, "", e, d, c] }); };
  for (const r of rs) {
    if (r.journal !== cur) { close(); cur = r.journal; e = 0; d = 0; c = 0; }
    const m = new Date(r.month + "T12:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
    rows.push({ cells: [`${r.journal} — ${names.get(r.journal) ?? ""}`, m, n(r.entries), n(r.debit), n(r.credit)] });
    e += n(r.entries); d += n(r.debit); c += n(r.credit); TE += n(r.entries); TD += n(r.debit); TC += n(r.credit);
  }
  close();
  if (rs.length) rows.push({ kind: "total", cells: ["Total général", "", TE, TD, TC] });
  return { title: "Journal centralisateur", columns: ["Journal", "Mois", "Écritures", "Débit", "Crédit"], numeric: [2, 3, 4], rows, note: TD === TC ? "Total des débits égal au total des crédits." : "Attention : débits et crédits ne s'équilibrent pas." };
}

async function balance(db: DB, p: EditionParams): Promise<EditionResult> {
  const data = await readEditionRows(db.rpc("balance_six", { p_du: p.du, p_au: p.au }).order("account"));
  const rs = (data ?? []) as { account: string; label: string | null; an_debit: number; an_credit: number; mvt_debit: number; mvt_credit: number; solde_debit: number; solde_credit: number }[];
  const rows: EditionRow[] = [];
  const zero = () => [0, 0, 0, 0, 0, 0];
  let cls = "", sub = zero();
  const tot = zero();
  const close = () => { if (cls) rows.push({ kind: "subtotal", cells: [`Classe ${cls}`, CLASSES[cls] ?? "", ...sub] }); };
  for (const r of rs) {
    const k = r.account[0];
    if (k !== cls) { close(); cls = k; sub = zero(); }
    const v = [r.an_debit, r.an_credit, r.mvt_debit, r.mvt_credit, r.solde_debit, r.solde_credit].map(n);
    v.forEach((x, i) => { sub[i] += x; tot[i] += x; });
    rows.push({ cells: [r.account, r.label ?? "", ...v] });
  }
  close();
  if (rs.length) rows.push({ kind: "total", cells: ["Total", "", ...tot] });
  const ok = tot[2] === tot[3] && tot[4] === tot[5];
  return { title: "Balance générale", columns: ["Compte", "Intitulé", "À-nouveaux débit", "À-nouveaux crédit", "Mouvements débit", "Mouvements crédit", "Solde débiteur", "Solde créditeur"], numeric: [2, 3, 4, 5, 6, 7], rows,
    note: ok ? "Balance équilibrée : mouvements et soldes débiteurs égaux aux créditeurs." : "Attention : la balance n'est pas équilibrée." };
}

async function grandLivre(db: DB, p: EditionParams): Promise<EditionResult> {
  let q = db.from("entry_lines").select("account, label, debit, credit, partner, entry:journal_entries!inner(number, journal, entry_date, label, status)")
    .eq("entry.status", "validee").gte("entry.entry_date", p.du).lte("entry.entry_date", p.au).order("account").order("id");
  if (p.compte) q = q.like("account", `${p.compte}%`);
  const data = await readEditionRows(q);
  const ls = ((data ?? []) as unknown as Line[]).sort((a, b) => a.account.localeCompare(b.account) || a.entry.entry_date.localeCompare(b.entry.entry_date) || (a.entry.number ?? "").localeCompare(b.entry.number ?? ""));
  const accs = await readEditionRows(db.from("accounts").select("number, label").order("number"));
  const label = new Map(((accs ?? []) as { number: string; label: string }[]).map((a) => [a.number, a.label]));
  const rows: EditionRow[] = [];
  let cur = "", d = 0, c = 0, TD = 0, TC = 0;
  const close = () => { if (cur) rows.push({ kind: "subtotal", cells: [`Total ${cur}`, "", "", "", d, c, d - c] }); };
  for (const l of ls) {
    if (l.account !== cur) { close(); cur = l.account; d = 0; c = 0; rows.push({ kind: "head", cells: [`${l.account} — ${label.get(l.account) ?? ""}`, "", "", "", null, null, null] }); }
    d += n(l.debit); c += n(l.credit); TD += n(l.debit); TC += n(l.credit);
    rows.push({ cells: [l.entry.entry_date, l.entry.number, l.entry.journal, [l.label ?? l.entry.label, l.partner].filter(Boolean).join(" — "), n(l.debit), n(l.credit), d - c] });
  }
  close();
  if (ls.length) rows.push({ kind: "total", cells: ["Total général", "", "", "", TD, TC, TD - TC] });
  return { title: `Grand livre${p.compte ? ` (comptes ${p.compte}…)` : ""}`, columns: ["Date", "N° d'écriture", "Journal", "Libellé", "Débit", "Crédit", "Solde"], numeric: [4, 5, 6], rows,
    note: "Mouvements de la période ; le solde progressif part de zéro au début de la période." };
}

async function balanceTiers(db: DB, p: EditionParams): Promise<EditionResult> {
  const type = p.type && TIERS_KIND[p.type] ? p.type : "fournisseur";
  const data = await readEditionRows(db.rpc("tiers_balance", { p_du: p.du, p_au: p.au, p_kind: type }).order("code"));
  const rs = ((data ?? []) as { code: string; name: string; collective_account: string | null; ouverture: number; debit: number; credit: number; solde: number }[]).sort((a, b) => a.code.localeCompare(b.code));
  const t = [0, 0, 0, 0];
  const rows: EditionRow[] = rs.map((r) => { const v = [r.ouverture, r.debit, r.credit, r.solde].map(n); v.forEach((x, i) => (t[i] += x)); return { cells: [r.code, r.name, r.collective_account, ...v] }; });
  if (rs.length) rows.push({ kind: "total", cells: ["Total", `${rs.length} tiers`, "", ...t] });
  return { title: `Balance des tiers — ${TIERS_KIND[type]}`, columns: ["Code", "Tiers", "Compte", "Solde d'ouverture", "Débit", "Crédit", "Solde"], numeric: [3, 4, 5, 6], rows };
}

async function grandLivreTiers(db: DB, p: EditionParams): Promise<EditionResult> {
  const type = p.type && TIERS_KIND[p.type] ? p.type : "fournisseur";
  const data = await readEditionRows(db.from("entry_lines").select("account, label, debit, credit, tiers:third_parties!inner(code, name, kind), entry:journal_entries!inner(number, journal, entry_date, label, status)")
    .eq("tiers.kind", type).eq("entry.status", "validee").gte("entry.entry_date", p.du).lte("entry.entry_date", p.au).order("id"));
  type TL = Line & { tiers: { code: string; name: string } };
  const ls = ((data ?? []) as unknown as TL[]).sort((a, b) => a.tiers.code.localeCompare(b.tiers.code) || a.entry.entry_date.localeCompare(b.entry.entry_date));
  const rows: EditionRow[] = [];
  let cur = "", d = 0, c = 0, TD = 0, TC = 0;
  const close = () => { if (cur) rows.push({ kind: "subtotal", cells: [`Total ${cur}`, "", "", "", d, c, d - c] }); };
  for (const l of ls) {
    if (l.tiers.code !== cur) { close(); cur = l.tiers.code; d = 0; c = 0; rows.push({ kind: "head", cells: [`${l.tiers.code} — ${l.tiers.name}`, "", "", "", null, null, null] }); }
    d += n(l.debit); c += n(l.credit); TD += n(l.debit); TC += n(l.credit);
    rows.push({ cells: [l.entry.entry_date, l.entry.number, l.entry.journal, l.label ?? l.entry.label, n(l.debit), n(l.credit), d - c] });
  }
  close();
  if (ls.length) rows.push({ kind: "total", cells: ["Total général", "", "", "", TD, TC, TD - TC] });
  return { title: `Grand livre des tiers — ${TIERS_KIND[type]}`, columns: ["Date", "N° d'écriture", "Journal", "Libellé", "Débit", "Crédit", "Solde"], numeric: [4, 5, 6], rows };
}

export async function loadEdition(db: DB, key: string, p: EditionParams): Promise<EditionResult | null> {
  switch (key) {
    case "journal": return entries(db, p, "validee");
    case "brouillard": return entries(db, p, "brouillon");
    case "centralisateur": return centralizer(db, p);
    case "balance": return balance(db, p);
    case "grand_livre": return grandLivre(db, p);
    case "balance_tiers": return balanceTiers(db, p);
    case "grand_livre_tiers": return grandLivreTiers(db, p);
    default: return null;
  }
}

/** Lignes prêtes pour l'export (en-tête de l'édition, période, colonnes, données). */
export function editionCsvRows(r: EditionResult, p: EditionParams, clinic: string): Cell[][] {
  return [[clinic], [r.title], [`Du ${p.du} au ${p.au}`], [], r.columns, ...r.rows.map((x) => x.cells), ...(r.note ? [[], [r.note]] : [])];
}
