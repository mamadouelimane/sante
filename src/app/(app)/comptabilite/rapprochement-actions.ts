"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { parseCsv, parseDate } from "@/lib/csv";
import { str } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const enc = encodeURIComponent;
const amount = (s: string | undefined) => {
  const v = (s ?? "").replace(/[\s ]/g, "").replace(/F?CFA|XOF/gi, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(v) ? Math.round(Number(v)) : null;
};

/** Lignes d'un relevé CSV : date ; libellé ; [référence] ; montant (signé) ou débit ; crédit. */
async function parseStatement(text: string) {
  const rows = parseCsv(text);
  if (!rows.length) return { lines: [], errors: ["Fichier vide"] };
  const head = rows[0].map((h) => h.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim());
  const hasHead = head.some((h) => /date|libelle|montant|debit|credit/.test(h));
  const col = (re: RegExp, def: number) => { const i = head.findIndex((h) => re.test(h)); return hasHead && i >= 0 ? i : def; };
  const cDate = col(/date/, 0), cLab = col(/libelle|designation|operation|description/, 1), cRef = hasHead ? head.findIndex((h) => /ref|transaction|id/.test(h)) : -1;
  const cAmt = hasHead ? head.findIndex((h) => /montant|amount/.test(h)) : rows[0].length >= 4 ? 3 : 2;
  const cDeb = hasHead ? head.findIndex((h) => /debit/.test(h)) : -1, cCre = hasHead ? head.findIndex((h) => /credit/.test(h)) : -1;
  const lines: { op_date: string; label: string; reference: string | null; amount: number }[] = [];
  const errors: string[] = [];
  rows.slice(hasHead ? 1 : 0).forEach((r, i) => {
    const d = parseDate((r[cDate] ?? "").trim());
    let a: number | null = null;
    if (cAmt >= 0) a = amount(r[cAmt]);
    else if (cDeb >= 0 || cCre >= 0) { const db = amount(r[cDeb]) ?? 0, cr = amount(r[cCre]) ?? 0; a = cr - db; }
    if (!d || a === null || a === 0) { errors.push(`Ligne ${i + (hasHead ? 2 : 1)} ignorée (date ou montant illisible)`); return; }
    lines.push({ op_date: d, label: (r[cLab] ?? "").trim().slice(0, 200) || "Opération", reference: cRef >= 0 ? (r[cRef] ?? "").trim().slice(0, 80) || null : null, amount: a });
  });
  return { lines, errors };
}

export async function importStatement(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const file = f.get("file") as File | null;
  const account = String(f.get("account") ?? "521");
  const closing = amount(String(f.get("closing_balance") ?? ""));
  if (!file || file.size === 0) redirect(`/comptabilite/rapprochement?erreur=${enc("Choisissez le fichier du relevé (CSV)")}`);
  if (closing === null) redirect(`/comptabilite/rapprochement?erreur=${enc("Solde de fin du relevé obligatoire")}`);
  const { lines, errors } = await parseStatement(await file!.text());
  if (!lines.length) redirect(`/comptabilite/rapprochement?erreur=${enc(errors[0] ?? "Aucune opération lisible")}`);
  const dates = lines.map((l) => l.op_date).sort();
  const { data: st, error } = await supabase.from("bank_statements").insert({
    clinic_id: staff.clinic_id, account, label: str(f.get("label")) ?? file!.name, period_from: dates[0], period_to: dates.at(-1),
    opening_balance: amount(String(f.get("opening_balance") ?? "")) ?? 0, closing_balance: closing, imported_by: staff.id,
  }).select("id").single();
  if (error) redirect(`/comptabilite/rapprochement?erreur=${enc(error.message)}`);
  const { error: e2 } = await supabase.from("bank_lines").insert(lines.map((l) => ({ ...l, clinic_id: staff.clinic_id, statement_id: st!.id })));
  if (e2) redirect(`/comptabilite/rapprochement?erreur=${enc(e2.message)}`);
  const { data: n } = await supabase.rpc("bank_auto_match", { p_statement: st!.id });
  redirect(`/comptabilite/rapprochement/${st!.id}?ok=${enc(`${lines.length} opération(s) importée(s), ${n ?? 0} rapprochée(s) automatiquement${errors.length ? ` · ${errors.length} ligne(s) ignorée(s)` : ""}`)}`);
}

export async function autoMatch(id: string) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bank_auto_match", { p_statement: id });
  revalidatePath(`/comptabilite/rapprochement/${id}`);
  redirect(`/comptabilite/rapprochement/${id}?${error ? `erreur=${enc(error.message)}` : `ok=${enc(`${data ?? 0} opération(s) rapprochée(s)`)}`}`);
}

export async function matchLine(statementId: string, bankLine: string, f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.rpc("bank_match", { p_bank_line: bankLine, p_entry_line: str(f.get("entry_line")) });
  revalidatePath(`/comptabilite/rapprochement/${statementId}`);
  redirect(`/comptabilite/rapprochement/${statementId}?${error ? `erreur=${enc(error.message)}` : "ok=Rapprochement%20mis%20%C3%A0%20jour"}`);
}

export async function bookLine(statementId: string, bankLine: string, f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.rpc("bank_book_line", { p_bank_line: bankLine, p_account: String(f.get("account") ?? ""), p_label: str(f.get("label")) ?? "" });
  revalidatePath(`/comptabilite/rapprochement/${statementId}`);
  redirect(`/comptabilite/rapprochement/${statementId}?${error ? `erreur=${enc(error.message)}` : "ok=%C3%89criture%20pass%C3%A9e%20et%20rapproch%C3%A9e"}`);
}

export async function runAutoLettrage() {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("auto_lettrage");
  const r = (data ?? {}) as Record<string, number>;
  redirect(`/comptabilite/lettrage?${error ? `erreur=${enc(error.message)}` : `ok=${enc(`${(r.patients ?? 0) + (r.organismes ?? 0) + (r.fournisseurs ?? 0)} ligne(s) lettrée(s)`)}`}`);
}

export async function manualLettrage(account: string, f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const ids = f.getAll("line").map(String);
  const { data, error } = await supabase.rpc("lettrer", { p_lines: ids });
  redirect(`/comptabilite/lettrage?compte=${account}&${error ? `erreur=${enc(error.message)}` : `ok=${enc(`Lettrage ${data} posé sur ${ids.length} lignes`)}`}`);
}

export async function unletter(account: string, code: string) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.rpc("delettrer", { p_account: account, p_code: code });
  redirect(`/comptabilite/lettrage?compte=${account}&${error ? `erreur=${enc(error.message)}` : `ok=${enc(`Lettrage ${code} retiré`)}`}`);
}

export async function saveProvisionRules(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const rows = (["4111", "4112", "4113"] as const).flatMap((a) => [1, 2, 3].flatMap((k) => {
    const d = Number(f.get(`d_${a}_${k}`)), t = Number(f.get(`t_${a}_${k}`));
    return d >= 30 && t >= 1 && t <= 100 ? [{ clinic_id: staff.clinic_id, account: a, min_days: Math.round(d), rate: Math.round(t) }] : [];
  }));
  const del = await supabase.from("provision_rules").delete().eq("clinic_id", staff.clinic_id);
  const ins = del.error ? del : rows.length ? await supabase.from("provision_rules").insert(rows) : { error: null };
  redirect(`/comptabilite/depreciations?${ins.error ? `erreur=${enc(ins.error.message)}` : "ok=R%C3%A8gles%20enregistr%C3%A9es"}`);
}

export async function postProvisions(f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(f.get("date"))) ? String(f.get("date")) : new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase.rpc("post_provisions", { p_date: d });
  const r = (data ?? {}) as { montant: number };
  redirect(`/comptabilite/depreciations?${error ? `erreur=${enc(error.message)}` : `ok=${enc(r.montant === 0 ? "Dépréciations déjà à jour" : r.montant > 0 ? `Dotation de ${r.montant.toLocaleString("fr-FR")} F CFA passée` : `Reprise de ${(-r.montant).toLocaleString("fr-FR")} F CFA passée`)}`}`);
}
