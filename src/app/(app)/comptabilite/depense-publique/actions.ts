"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt, todayISO } from "@/lib/format";

const P = "/comptabilite/depense-publique";
const done = (vue: string, error: { message: string } | null, ok = "1") => {
  revalidatePath(P);
  redirect(`${P}?vue=${vue}&${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`);
};

export async function savePfSettings(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pf_set_settings", { p_enabled: f.get("enabled") === "on", p_ordonnateurs: f.getAll("ordonnateurs").map(String), p_comptables: f.getAll("comptables").map(String) });
  done("reglages", error);
}

export async function addBudgetLine(f: FormData) {
  const staff = await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.from("budget_lines").insert({ clinic_id: staff.clinic_id, year: toInt(f.get("year"), new Date().getFullYear()), account_prefix: String(f.get("prefix") ?? "").trim(), label: String(f.get("label") ?? "").trim(), amount: toInt(f.get("amount")) });
  done("situation", error ? { message: error.code === "23505" ? "Cette ligne existe déjà pour l'exercice" : error.message.includes("prefix") ? "Compte de ligne invalide (classe 2, 6 ou 7)" : error.message } : null);
}

export async function commit(f: FormData) {
  await requireRole(["admin", "direction", "comptable", "achats"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pf_commit", { p_line: String(f.get("line_id") ?? ""), p_supplier: str(f.get("supplier_id")), p_object: String(f.get("object") ?? ""), p_amount: toInt(f.get("amount")) });
  done("engagements", error);
}

export async function decide(id: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pf_decide_commitment", { p_id: id, p_approve: f.get("decision") === "viser", p_reason: str(f.get("reason")) ?? "" });
  done("engagements", error);
}

export async function liquidate(id: string, f: FormData) {
  await requireRole(["admin", "direction", "comptable", "achats"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pf_liquidate", { p_commitment: id, p_amount: toInt(f.get("amount")), p_account: String(f.get("account") ?? ""), p_invoice_ref: String(f.get("invoice_ref") ?? ""), p_service_done: String(f.get("service_done") ?? todayISO()), p_close: f.get("close") === "on" });
  done("liquidations", error);
}

export async function mandate(liquidationId: string) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pf_mandate", { p_liquidation: liquidationId });
  done("mandats", error);
}

export async function takeCharge(id: string, f: FormData) {
  await requireRole(["admin", "direction", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pf_take_charge", { p_mandate: id, p_accept: f.get("decision") === "accepter", p_reason: str(f.get("reason")) ?? "" });
  done("mandats", error);
}

export async function pay(id: string, f: FormData) {
  await requireRole(["admin", "direction", "comptable"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("pf_pay", { p_mandate: id, p_method: String(f.get("method") ?? "banque"), p_reference: str(f.get("reference")) ?? "", p_date: String(f.get("paid_on") ?? todayISO()) });
  done("mandats", error);
}
