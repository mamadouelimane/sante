"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { parseCsv } from "@/lib/csv";
import { ACCOUNTING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
const COLS: Record<string, string[]> = { journal: ["journal", "jnl", "codejournal"], date: ["date", "dateecriture"], piece: ["piece", "numeropiece", "nopiece", "reference"], libelle: ["libelle", "libelleecriture"], compte: ["compte", "comptegeneral", "numerocompte"], tiers: ["tiers", "codetiers", "compteauxiliaire"], debit: ["debit"], credit: ["credit"] };
const amount = (s: string) => { const v = s.replace(/[\s  ]/g, "").replace(",", "."); return v === "" ? 0 : Number(v); };
const isoDate = (s: string) => { const t = s.trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t; const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null; };

/** Import d'écritures depuis un fichier CSV (Excel, autre logiciel) : tout ou rien, au brouillard. */
export async function importEntries(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const file = f.get("fichier");
  const back = (q: string) => redirect(`/comptabilite/import-export?${q}`);
  if (!(file instanceof File) || file.size === 0) back(`erreur=${msg("Choisissez un fichier CSV.")}`);
  if ((file as File).size > 2_000_000) back(`erreur=${msg("Fichier trop volumineux (2 Mo au plus).")}`);
  const rows = parseCsv(await (file as File).text());
  if (rows.length < 2) back(`erreur=${msg("Le fichier ne contient aucune ligne d'écriture.")}`);
  const head = rows[0].map(norm);
  const idx: Record<string, number> = {};
  for (const [k, names] of Object.entries(COLS)) idx[k] = head.findIndex((h) => names.includes(h));
  const missing = ["journal", "date", "compte", "debit", "credit"].filter((k) => idx[k] < 0);
  if (missing.length) back(`erreur=${msg(`Colonnes manquantes : ${missing.join(", ")}. Attendu : Journal ; Date ; Pièce ; Libellé ; Compte ; Tiers ; Débit ; Crédit.`)}`);
  if (rows.length > 2001) back(`erreur=${msg("2 000 lignes au plus par import.")}`);
  const [{ data: journals }, { data: accs }, { data: tiers }, { data: closed }] = await Promise.all([
    supabase.from("account_journals").select("code").eq("active", true),
    supabase.from("accounts").select("number").eq("active", true),
    supabase.from("third_parties").select("id, code, name"),
    supabase.from("fiscal_periods").select("month").not("closed_at", "is", null),
  ]);
  const J = new Set((journals ?? []).map((j) => j.code)), A = new Set((accs ?? []).map((a) => a.number));
  const TP = new Map((tiers ?? []).map((t) => [t.code, t])), CL = new Set((closed ?? []).map((c) => c.month));
  const errors: string[] = [];
  type G = { journal: string; date: string; piece: string; label: string; lines: { account: string; debit: number; credit: number; label: string; third_party_id: string | null; partner: string | null }[] };
  const groups = new Map<string, G>();
  rows.slice(1).forEach((r, i) => {
    const n = i + 2, cell = (k: string) => (idx[k] >= 0 ? (r[idx[k]] ?? "").trim() : "");
    const journal = cell("journal").toUpperCase(), date = isoDate(cell("date")), account = cell("compte"), tc = cell("tiers").toUpperCase();
    const debit = amount(cell("debit")), credit = amount(cell("credit"));
    if (!J.has(journal)) errors.push(`ligne ${n} : journal « ${journal} » inconnu`);
    if (!date) errors.push(`ligne ${n} : date « ${cell("date")} » illisible`);
    else if (CL.has(date.slice(0, 7) + "-01")) errors.push(`ligne ${n} : période close`);
    if (!A.has(account)) errors.push(`ligne ${n} : compte « ${account} » absent du plan comptable`);
    if (!Number.isInteger(debit) || !Number.isInteger(credit) || debit < 0 || credit < 0 || (debit > 0) === (credit > 0)) errors.push(`ligne ${n} : montant invalide (un débit ou un crédit, en francs entiers)`);
    const tp = tc ? TP.get(tc) : null;
    if (tc && !tp) errors.push(`ligne ${n} : tiers « ${tc} » inconnu`);
    const piece = cell("piece"), key = `${journal}|${date}|${piece || `ligne${n}`}`;
    const g = groups.get(key) ?? { journal, date: date ?? "", piece, label: cell("libelle") || piece || "Écriture importée", lines: [] };
    g.lines.push({ account, debit, credit, label: cell("libelle") || g.label, third_party_id: tp?.id ?? null, partner: tp?.name ?? null });
    groups.set(key, g);
  });
  for (const g of groups.values()) {
    const d = g.lines.reduce((s, l) => s + l.debit, 0), c = g.lines.reduce((s, l) => s + l.credit, 0);
    if (d !== c) errors.push(`pièce ${g.piece || "(sans n°)"} du ${g.date} : déséquilibrée (débit ${d}, crédit ${c})`);
  }
  if (errors.length) back(`erreur=${msg(`Import refusé, rien n'a été enregistré (${errors.length} anomalie(s)) : ${errors.slice(0, 6).join(" ; ")}${errors.length > 6 ? "…" : ""}`)}`);
  let n = 0;
  for (const g of groups.values()) {
    const { data: e, error } = await supabase.from("journal_entries").insert({ clinic_id: staff.clinic_id, journal: g.journal, entry_date: g.date, label: (g.piece ? `${g.piece} — ${g.label}` : g.label).slice(0, 300), source_type: "import", created_by: staff.id }).select("id").single();
    if (error) back(`erreur=${msg(`${n} écriture(s) importée(s) puis arrêt : ${error.message}`)}`);
    const { error: el } = await supabase.from("entry_lines").insert(g.lines.map((l) => ({ ...l, clinic_id: staff.clinic_id, entry_id: e!.id })));
    if (el) { await supabase.from("journal_entries").delete().eq("id", e!.id); back(`erreur=${msg(`${n} écriture(s) importée(s) puis arrêt : ${el.message}`)}`); }
    n++;
  }
  revalidatePath("/comptabilite/saisie");
  back(`importees=${n}&lignes=${rows.length - 1}`);
}
