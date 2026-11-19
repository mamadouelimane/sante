"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;

export async function saveBudgetLine(year: number, f: FormData) {
  await requireRole(["admin", "direction"]);
  const prefix = String(f.get("account_prefix") ?? "").trim();
  const amount = Math.round(Number(String(f.get("amount") ?? "").replace(/\s/g, "")));
  if (!/^6\d{1,5}$/.test(prefix) || !Number.isFinite(amount) || amount < 0) redirect(`/comptabilite/budget?annee=${year}&erreur=${enc("Compte de charge (6…) et montant obligatoires.")}`);
  const supabase = await createClient();
  const dep = str(f.get("department_id"));
  let q = supabase.from("budget_lines").select("id").eq("year", year).eq("account_prefix", prefix);
  q = dep ? q.eq("department_id", dep) : q.is("department_id", null);
  const { data: ex } = await q.maybeSingle();
  const row = { year, account_prefix: prefix, department_id: dep, label: str(f.get("label")) ?? prefix, amount };
  const { error } = ex ? await supabase.from("budget_lines").update(row).eq("id", ex.id) : await supabase.from("budget_lines").insert(row);
  if (error) redirect(`/comptabilite/budget?annee=${year}&erreur=${enc(error.message)}`);
  revalidatePath("/comptabilite/budget");
  redirect(`/comptabilite/budget?annee=${year}&ok=1`);
}
export async function deleteBudgetLine(year: number, id: string) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  await supabase.from("budget_lines").delete().eq("id", id);
  revalidatePath("/comptabilite/budget");
  redirect(`/comptabilite/budget?annee=${year}`);
}
export async function remind(invoiceId: string, f: FormData) {
  await requireRole(["admin", "direction", "comptable", "caisse"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("remind_invoice", {
    p_invoice: invoiceId, p_channel: String(f.get("channel") ?? "appel"), p_note: str(f.get("note")), p_promise: str(f.get("promise")), p_sms: str(f.get("sms")),
  });
  if (error) redirect(`/comptabilite/recouvrement?erreur=${enc(error.message)}#${invoiceId}`);
  revalidatePath("/comptabilite/recouvrement");
  redirect(`/comptabilite/recouvrement?ok=1#${invoiceId}`);
}
