"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Crée ou modifie un journal. */
export async function saveJournal(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const code = String(f.get("code") ?? "").trim().toUpperCase();
  const label = str(f.get("label"));
  const kind = String(f.get("kind") ?? "od");
  const counterpart = str(f.get("counterpart_account"))?.split(" ")[0] ?? null;
  if (!/^[A-Z0-9]{2,4}$/.test(code)) redirect(`/comptabilite/journaux?erreur=${msg("Le code compte 2 à 4 lettres ou chiffres (ex. BQ2).")}`);
  if (!label || label.length < 3) redirect(`/comptabilite/journaux?erreur=${msg("Indiquez l'intitulé du journal.")}`);
  if (counterpart) {
    const { data: a } = await supabase.from("accounts").select("number").eq("number", counterpart).maybeSingle();
    if (!a) redirect(`/comptabilite/journaux?erreur=${msg(`Le compte ${counterpart} n'existe pas dans le plan comptable.`)}`);
  }
  const { error } = await supabase.from("account_journals").upsert({ clinic_id: staff.clinic_id, code, label, kind, counterpart_account: counterpart }, { onConflict: "clinic_id,code" });
  if (error) redirect(`/comptabilite/journaux?erreur=${msg(error.message)}`);
  revalidatePath("/comptabilite/journaux");
  redirect(`/comptabilite/journaux?ok=${code}`);
}

export async function toggleJournal(code: string, active: boolean) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  await supabase.from("account_journals").update({ active }).eq("code", code);
  revalidatePath("/comptabilite/journaux");
  redirect("/comptabilite/journaux");
}

/** Saisie au kilomètre : une écriture du brouillard (non validée) dans le journal et le mois choisis. */
export async function addDraftEntry(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const journal = String(f.get("journal") ?? "");
  const mois = String(f.get("mois") ?? "");
  const back = (q: string) => redirect(`/comptabilite/saisie?journal=${journal}&mois=${mois}&${q}#saisie`);
  const d = String(f.get("entry_date") ?? "");
  const label = str(f.get("label"));
  const piece = str(f.get("piece"));
  if (!ISO.test(d) || !d.startsWith(mois)) back(`erreur=${msg("La date doit tomber dans le mois affiché.")}`);
  if (!label) back(`erreur=${msg("Indiquez le libellé de l'écriture.")}`);
  const { data: j } = await supabase.from("account_journals").select("code, counterpart_account").eq("code", journal).eq("active", true).maybeSingle();
  if (!j) back(`erreur=${msg("Journal inconnu ou fermé.")}`);
  const lines: { account: string; debit: number; credit: number; label: string | null; department_id: string | null; third_party_id?: string | null; partner?: string | null }[] = [];
  const codes = [...new Set(Array.from({ length: 10 }, (_, i) => str(f.get(`tiers_${i}`))?.split(" ")[0]).filter(Boolean))] as string[];
  const { data: tiers } = codes.length ? await supabase.from("third_parties").select("id, code, name").in("code", codes) : { data: [] };
  const tmap = new Map((tiers ?? []).map((t) => [t.code, t]));
  for (let i = 0; i < 10; i++) {
    const account = str(f.get(`account_${i}`))?.split(" ")[0] ?? null;
    const debit = Math.max(0, toInt(f.get(`debit_${i}`)));
    const credit = Math.max(0, toInt(f.get(`credit_${i}`)));
    if (!account && !debit && !credit) continue;
    if (!account) back(`erreur=${msg(`Ligne ${i + 1} : choisissez un compte.`)}`);
    if ((debit > 0) === (credit > 0)) back(`erreur=${msg(`Ligne ${i + 1} : saisissez soit un débit, soit un crédit.`)}`);
    const tc = str(f.get(`tiers_${i}`))?.split(" ")[0] ?? null;
    const tp = tc ? tmap.get(tc) : null;
    if (tc && !tp) back(`erreur=${msg(`Ligne ${i + 1} : tiers ${tc} inconnu.`)}`);
    if (tp && !account!.startsWith("4")) back(`erreur=${msg(`Ligne ${i + 1} : un tiers ne se rattache qu'à un compte de la classe 4.`)}`);
    lines.push({ account: account!, debit, credit, label: str(f.get(`line_label_${i}`)), department_id: str(f.get(`department_${i}`)), third_party_id: tp?.id ?? null, partner: tp?.name ?? null });
  }
  const sd = lines.reduce((s, l) => s + l.debit, 0), sc = lines.reduce((s, l) => s + l.credit, 0);
  // Journal de trésorerie : la contrepartie (caisse, banque) est équilibrée automatiquement.
  if (sd !== sc && j!.counterpart_account) {
    const diff = sd - sc;
    lines.push({ account: j!.counterpart_account, debit: diff < 0 ? -diff : 0, credit: diff > 0 ? diff : 0, label: null, department_id: null });
  }
  if (lines.length < 2) back(`erreur=${msg("Une écriture compte au moins deux lignes (ou une ligne dans un journal à contrepartie automatique).")}`);
  const fullLabel = (piece ? `${piece} — ${label}` : label!).slice(0, 300);
  const { data: e, error } = await supabase.from("journal_entries").insert({ clinic_id: staff.clinic_id, journal, entry_date: d, label: fullLabel, created_by: staff.id }).select("id").single();
  if (error) back(`erreur=${msg(error.message)}`);
  const { error: el } = await supabase.from("entry_lines").insert(lines.map((l) => ({ ...l, label: l.label ?? label, clinic_id: staff.clinic_id, entry_id: e!.id })));
  if (el) { await supabase.from("journal_entries").delete().eq("id", e!.id); back(`erreur=${msg(el.message.includes("foreign key") ? "Compte inexistant dans le plan comptable." : el.message)}`); }
  revalidatePath("/comptabilite/saisie");
  back("ok=ajoutee");
}

export async function deleteDraftEntry(id: string, journal: string, mois: string) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.from("journal_entries").delete().eq("id", id).eq("status", "brouillon");
  revalidatePath("/comptabilite/saisie");
  redirect(`/comptabilite/saisie?journal=${journal}&mois=${mois}&${error ? `erreur=${msg(error.message)}` : "ok=supprimee"}`);
}

export async function validateDraft(journal: string, mois: string) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("validate_brouillard", { p_journal: journal, p_month: `${mois}-01` });
  if (error) redirect(`/comptabilite/saisie?journal=${journal}&mois=${mois}&erreur=${msg(error.message)}`);
  const r = data as { validees: number; refusees: number };
  revalidatePath("/comptabilite/saisie");
  redirect(`/comptabilite/saisie?journal=${journal}&mois=${mois}&validees=${r.validees}&refusees=${r.refusees}`);
}
