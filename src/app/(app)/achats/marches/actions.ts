"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const PROC = ["admin", "achats", "direction"] as const;
const msg = (s: string) => encodeURIComponent(s);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

export async function planTender(f: FormData) {
  await requireRole([...PROC]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("plan_tender", {
    p_subject: str(f.get("subject")) ?? "", p_nature: String(f.get("nature") ?? "fournitures"), p_category: str(f.get("category")) ?? "divers",
    p_amount: toInt(f.get("amount")), p_procedure: String(f.get("procedure") ?? "cotation"), p_justification: str(f.get("justification")), p_launch: date(f.get("launch")),
  });
  if (error) redirect(`/achats/marches?erreur=${msg(error.message)}`);
  const r = data as { id: string; warnings: string[] };
  revalidatePath("/achats/marches");
  redirect(`/achats/marches/${r.id}?ok=planifie${r.warnings.length ? `&alerte=${msg(r.warnings.join(" ; "))}` : ""}`);
}

export async function tenderStep(id: string, step: string, f: FormData) {
  await requireRole([...PROC]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("tender_step", { p_tender: id, p_step: step, p_date: date(f.get("date")), p_note: str(f.get("note")) });
  if (error) redirect(`/achats/marches/${id}?erreur=${msg(error.message)}`);
  revalidatePath(`/achats/marches/${id}`);
  redirect(`/achats/marches/${id}?ok=${step}`);
}

export async function addBid(id: string, f: FormData) {
  await requireRole([...PROC]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_bid", { p_tender: id, p_supplier: String(f.get("supplier_id") ?? ""), p_amount: toInt(f.get("amount")), p_compliant: f.get("compliant") !== "0", p_note: str(f.get("note")) });
  if (error) redirect(`/achats/marches/${id}?erreur=${msg(error.message)}`);
  revalidatePath(`/achats/marches/${id}`);
  redirect(`/achats/marches/${id}?ok=offre`);
}

export async function awardTender(id: string, bid: string, f: FormData) {
  await requireRole([...PROC]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("award_tender", { p_tender: id, p_bid: bid, p_note: str(f.get("note")) });
  if (error) redirect(`/achats/marches/${id}?erreur=${msg(error.message)}`);
  revalidatePath(`/achats/marches/${id}`);
  redirect(`/achats/marches/${id}?ok=attribue`);
}

export async function saveThresholds(f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_procurement_settings", { p_quote: toInt(f.get("threshold_quote")), p_drp: toInt(f.get("threshold_drp")), p_min: toInt(f.get("min_quotes"), 3) });
  if (error) redirect(`/achats/marches?erreur=${msg(error.message)}`);
  revalidatePath("/achats/marches");
  redirect("/achats/marches?ok=seuils");
}
