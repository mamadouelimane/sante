"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt, todayISO } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

/** Comptabilise factures, encaissements, règlements et dépenses en attente. */
export async function postPending(f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const until = date(f.get("until")) ?? todayISO();
  const { data, error } = await supabase.rpc("post_pending", { p_until: until });
  if (error) redirect(`/comptabilite?erreur=${msg(error.message)}`);
  const { data: dep, error: e2 } = await supabase.rpc("post_deposits", { p_until: until });
  if (e2) redirect(`/comptabilite?erreur=${msg(e2.message)}`);
  const { data: ventes, error: e3 } = await supabase.rpc("post_counter_sales", { p_until: until });
  if (e3) redirect(`/comptabilite?erreur=${msg(e3.message)}`);
  const r: Record<string, number> = { ...(data as Record<string, number>), ...(dep as Record<string, number>), ventes_comptoir: Number(ventes ?? 0) };
  const n = Object.entries(r).filter(([k]) => k !== "periode_close").reduce((s, [, v]) => s + v, 0);
  revalidatePath("/comptabilite");
  redirect(`/comptabilite?ok=${msg(`${n} écriture(s) générée(s)${r.periode_close ? ` · ${r.periode_close} élément(s) daté(s) dans une période close, laissé(s) de côté` : ""}`)}`);
}

export async function setPeriod(month: string, close: boolean) {
  await requireRole(close ? ACCOUNTING : ["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_period", { p_month: month, p_close: close });
  if (error) redirect(`/comptabilite/periodes?erreur=${msg(error.message)}`);
  revalidatePath("/comptabilite/periodes");
  redirect(`/comptabilite/periodes?ok=${close ? "close" : "rouverte"}`);
}

/** Saisie manuelle d'une opération diverse, enregistrée puis validée si elle est équilibrée. */
export async function createEntry(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const label = str(f.get("label"));
  const d = date(f.get("entry_date"));
  const journal = String(f.get("journal") ?? "OD");
  const back = (e: string) => redirect(`/comptabilite/ecritures/nouvelle?erreur=${msg(e)}`);
  if (!label || !d) back("Indiquez la date et le libellé de l'écriture.");
  if (!["OD", "CA", "BQ", "MM", "AC", "VT"].includes(journal)) back("Journal inconnu.");
  const lines: { account: string; debit: number; credit: number; label: string | null; department_id: string | null }[] = [];
  for (let i = 0; i < 12; i++) {
    const account = str(f.get(`account_${i}`))?.split(" ")[0] ?? null;
    const debit = Math.max(0, toInt(f.get(`debit_${i}`)));
    const credit = Math.max(0, toInt(f.get(`credit_${i}`)));
    if (!account && !debit && !credit) continue;
    if (!account) back(`Ligne ${i + 1} : choisissez un compte.`);
    if ((debit > 0) === (credit > 0)) back(`Ligne ${i + 1} : saisissez soit un débit, soit un crédit.`);
    lines.push({ account: account!, debit, credit, label: str(f.get(`line_label_${i}`)), department_id: str(f.get(`department_${i}`)) });
  }
  if (lines.length < 2) back("Une écriture compte au moins deux lignes.");
  const d1 = lines.reduce((s, l) => s + l.debit, 0), c1 = lines.reduce((s, l) => s + l.credit, 0);
  if (d1 !== c1) back(`Écriture déséquilibrée : débit ${d1} ≠ crédit ${c1}.`);
  const { data: e, error } = await supabase.from("journal_entries").insert({ clinic_id: staff.clinic_id, journal, entry_date: d, label, created_by: staff.id }).select("id").single();
  if (error) back(error.message);
  const { error: el } = await supabase.from("entry_lines").insert(lines.map((l) => ({ ...l, clinic_id: staff.clinic_id, entry_id: e!.id })));
  if (el) { await supabase.from("journal_entries").delete().eq("id", e!.id); back(el.message.includes("foreign key") ? "Compte inexistant dans le plan comptable." : el.message); }
  const { error: ev } = await supabase.from("journal_entries").update({ status: "validee" }).eq("id", e!.id);
  if (ev) { await supabase.from("journal_entries").delete().eq("id", e!.id); back(ev.message); }
  redirect(`/comptabilite/ecritures/${e!.id}?ok=validee`);
}

/** Contre-passation d'une écriture validée (la seule façon de la corriger). */
export async function reverseEntry(id: string, f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const d = date(f.get("entry_date")) ?? todayISO();
  const { data: src } = await supabase.from("journal_entries").select("id, journal, label, number, status, entry_lines(account, debit, credit, label, department_id, partner)").eq("id", id).single();
  if (!src || src.status !== "validee") redirect(`/comptabilite/ecritures/${id}?erreur=${msg("Seule une écriture validée peut être contre-passée.")}`);
  const { count } = await supabase.from("journal_entries").select("id", { count: "exact", head: true }).eq("reverses", id);
  if (count) redirect(`/comptabilite/ecritures/${id}?erreur=${msg("Cette écriture a déjà été contre-passée.")}`);
  const { data: e, error } = await supabase.from("journal_entries").insert({
    clinic_id: staff.clinic_id, journal: src!.journal, entry_date: d, label: `Contre-passation de ${src!.number} — ${src!.label}`.slice(0, 300), reverses: id, created_by: staff.id,
  }).select("id").single();
  if (error) redirect(`/comptabilite/ecritures/${id}?erreur=${msg(error.message)}`);
  const lines = (src!.entry_lines as { account: string; debit: number; credit: number; label: string | null; department_id: string | null; partner: string | null }[])
    .map((l) => ({ clinic_id: staff.clinic_id, entry_id: e!.id, account: l.account, debit: l.credit, credit: l.debit, label: l.label, department_id: l.department_id, partner: l.partner }));
  await supabase.from("entry_lines").insert(lines);
  const { error: ev } = await supabase.from("journal_entries").update({ status: "validee" }).eq("id", e!.id);
  if (ev) redirect(`/comptabilite/ecritures/${id}?erreur=${msg(ev.message)}`);
  redirect(`/comptabilite/ecritures/${e!.id}?ok=contrepassee`);
}

export async function addSupplier(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const name = str(f.get("name"));
  if (!name) redirect(`/comptabilite/depenses?erreur=${msg("Nom du fournisseur obligatoire.")}`);
  const { error } = await supabase.from("suppliers").insert({
    clinic_id: staff.clinic_id, name, ninea: str(f.get("ninea")), phone: str(f.get("phone")), email: str(f.get("email")), address: str(f.get("address")),
  });
  if (error) redirect(`/comptabilite/depenses?erreur=${msg(error.code === "23505" ? "Ce fournisseur existe déjà." : error.message)}`);
  revalidatePath("/comptabilite/depenses");
  redirect(`/comptabilite/depenses?ok=fournisseur#nouvelle`);
}

export async function createExpense(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const amount = toInt(f.get("amount"));
  const supplier = str(f.get("supplier_id")), account = str(f.get("account"))?.split(" ")[0] ?? null, label = str(f.get("label"));
  if (!supplier || !account || !label || amount <= 0) redirect(`/comptabilite/depenses?erreur=${msg("Fournisseur, compte, libellé et montant sont obligatoires.")}#nouvelle`);
  const { data, error } = await supabase.from("expenses").insert({
    clinic_id: staff.clinic_id, supplier_id: supplier, account, label, amount, reference: str(f.get("reference")),
    expense_date: date(f.get("expense_date")) ?? todayISO(), due_date: date(f.get("due_date")), department_id: str(f.get("department_id")), created_by: staff.id,
  }).select("id").single();
  if (error) redirect(`/comptabilite/depenses?erreur=${msg(error.message)}#nouvelle`);
  redirect(`/comptabilite/depenses/${data!.id}?ok=enregistree`);
}

export async function payExpense(id: string, f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const method = String(f.get("method") ?? "");
  const { error } = await supabase.from("expense_payments").insert({
    clinic_id: staff.clinic_id, expense_id: id, amount: toInt(f.get("amount")), method: ["banque", "especes", "wave", "orange_money"].includes(method) ? method : "banque",
    reference: str(f.get("reference")), paid_on: date(f.get("paid_on")) ?? todayISO(), created_by: staff.id,
  });
  if (error) redirect(`/comptabilite/depenses/${id}?erreur=${msg(error.message.includes("amount") ? "Montant invalide." : error.message)}`);
  revalidatePath(`/comptabilite/depenses/${id}`);
  redirect(`/comptabilite/depenses/${id}?ok=payee`);
}

export async function cancelExpense(id: string) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { data: x } = await supabase.from("expenses").select("paid").eq("id", id).single();
  const { count } = await supabase.from("journal_entries").select("id", { count: "exact", head: true }).eq("source_type", "depense").eq("source_id", id);
  if ((x?.paid ?? 0) > 0 || count) redirect(`/comptabilite/depenses/${id}?erreur=${msg("Dépense déjà payée ou comptabilisée : passez une écriture de contre-passation.")}`);
  await supabase.from("expenses").update({ status: "annulee" }).eq("id", id);
  redirect(`/comptabilite/depenses/${id}?ok=annulee`);
}

export async function addAccount(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const number = String(f.get("number") ?? "").trim(), label = str(f.get("label"));
  if (!/^[1-9][0-9]{1,7}$/.test(number) || !label) redirect(`/comptabilite/plan?erreur=${msg("Numéro (2 à 8 chiffres, SYSCOHADA) et intitulé obligatoires.")}`);
  const { error } = await supabase.from("accounts").insert({ clinic_id: staff.clinic_id, number, label });
  if (error) redirect(`/comptabilite/plan?erreur=${msg(error.code === "23505" ? "Ce compte existe déjà." : error.message)}`);
  revalidatePath("/comptabilite/plan");
  redirect(`/comptabilite/plan?ok=${number}`);
}
