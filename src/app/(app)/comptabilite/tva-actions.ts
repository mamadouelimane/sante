"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);

export async function saveVatSettings(f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.rpc("enable_vat", { p_enabled: f.get("enabled") === "on", p_regime: str(f.get("regime")) ?? "", p_nif: str(f.get("nif")) ?? "" });
  revalidatePath("/comptabilite/tva");
  redirect(`/comptabilite/tva?${error ? `erreur=${msg(error.message)}` : "ok=1"}`);
}

export async function addVatRate(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const label = str(f.get("label"));
  const rate = Number(String(f.get("rate") ?? "").replace(",", "."));
  if (!label || !Number.isFinite(rate) || rate < 0 || rate > 100) redirect(`/comptabilite/tva?erreur=${msg("Indiquez un libellé et un taux entre 0 et 100.")}`);
  const { error } = await supabase.from("vat_rates").insert({ clinic_id: staff.clinic_id, label, rate });
  revalidatePath("/comptabilite/tva");
  redirect(`/comptabilite/tva?${error ? `erreur=${msg(error.message)}` : "ok=1"}`);
}

export async function removeVatRate(id: string) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  await supabase.from("vat_rates").update({ active: false }).eq("id", id);
  revalidatePath("/comptabilite/tva");
  redirect("/comptabilite/tva");
}
