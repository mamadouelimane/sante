"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt, todayISO } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const FREQ = ["aucune", "mensuelle", "trimestrielle", "semestrielle", "annuelle"];

export async function createTemplate(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const back = (e: string) => redirect(`/comptabilite/modeles?erreur=${msg(e)}#nouveau`);
  const name = str(f.get("name")), label = str(f.get("label")), journal = String(f.get("journal") ?? "");
  const frequency = String(f.get("frequency") ?? "aucune");
  const next = String(f.get("next_date") ?? ""), end = String(f.get("end_date") ?? "");
  if (!name || name.length < 3 || !label) back("Indiquez le nom du modèle et le libellé des écritures.");
  if (!FREQ.includes(frequency)) back("Périodicité inconnue.");
  if (frequency !== "aucune" && !ISO.test(next)) back("Indiquez la date de la première échéance.");
  const codes = [...new Set(Array.from({ length: 6 }, (_, i) => str(f.get(`tiers_${i}`))?.split(" ")[0]).filter(Boolean))] as string[];
  const { data: tiers } = codes.length ? await supabase.from("third_parties").select("id, code").in("code", codes) : { data: [] };
  const tmap = new Map((tiers ?? []).map((t) => [t.code, t.id]));
  const lines: { position: number; account: string; label: string | null; debit: number; credit: number; department_id: string | null; third_party_id: string | null }[] = [];
  for (let i = 0; i < 6; i++) {
    const account = str(f.get(`account_${i}`))?.split(" ")[0] ?? null;
    const debit = Math.max(0, toInt(f.get(`debit_${i}`))), credit = Math.max(0, toInt(f.get(`credit_${i}`)));
    if (!account && !debit && !credit) continue;
    if (!account || (debit > 0) === (credit > 0)) back(`Ligne ${i + 1} : un compte et soit un débit, soit un crédit.`);
    const tc = str(f.get(`tiers_${i}`))?.split(" ")[0];
    if (tc && !tmap.get(tc)) back(`Ligne ${i + 1} : tiers ${tc} inconnu.`);
    lines.push({ position: i, account: account!, label: str(f.get(`line_label_${i}`)), debit, credit, department_id: str(f.get(`department_${i}`)), third_party_id: tc ? tmap.get(tc)! : null });
  }
  if (lines.length < 2) back("Un modèle compte au moins deux lignes.");
  const d = lines.reduce((s, l) => s + l.debit, 0), c = lines.reduce((s, l) => s + l.credit, 0);
  if (d !== c) back(`Modèle déséquilibré : débit ${d} ≠ crédit ${c}.`);
  const { data: t, error } = await supabase.from("entry_templates").insert({
    clinic_id: staff.clinic_id, name, journal, label, frequency, next_date: frequency === "aucune" ? null : next, end_date: ISO.test(end) ? end : null,
  }).select("id").single();
  if (error) back(error.message);
  const { error: el } = await supabase.from("entry_template_lines").insert(lines.map((l) => ({ ...l, clinic_id: staff.clinic_id, template_id: t!.id })));
  if (el) { await supabase.from("entry_templates").delete().eq("id", t!.id); back(el.message.includes("foreign key") ? "Compte inexistant dans le plan comptable." : el.message); }
  revalidatePath("/comptabilite/modeles");
  redirect("/comptabilite/modeles?ok=cree");
}

/** Utilise un modèle : écriture au brouillard à la date choisie, à valider dans la saisie par journal. */
export async function applyTemplate(id: string, f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const d = ISO.test(String(f.get("date") ?? "")) ? String(f.get("date")) : todayISO();
  const { data: e, error } = await supabase.rpc("apply_entry_template", { p_template: id, p_date: d });
  if (error) redirect(`/comptabilite/modeles?erreur=${msg(error.message)}`);
  const { data: j } = await supabase.from("journal_entries").select("journal").eq("id", e as string).single();
  redirect(`/comptabilite/saisie?journal=${j!.journal}&mois=${d.slice(0, 7)}&ok=ajoutee`);
}

export async function generateRecurring(f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const until = ISO.test(String(f.get("until") ?? "")) ? String(f.get("until")) : todayISO();
  const { data, error } = await supabase.rpc("generate_recurring_entries", { p_until: until });
  if (error) redirect(`/comptabilite/modeles?erreur=${msg(error.message)}`);
  revalidatePath("/comptabilite/modeles");
  redirect(`/comptabilite/modeles?generees=${data}`);
}

export async function toggleTemplate(id: string, active: boolean) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  await supabase.from("entry_templates").update({ active }).eq("id", id);
  revalidatePath("/comptabilite/modeles");
  redirect("/comptabilite/modeles");
}
