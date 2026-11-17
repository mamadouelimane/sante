"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

export async function signReport(month: string, f: FormData) {
  await requireRole(["admin", "direction"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("sign_monthly_report", { p_month: `${month}-01`, p_comment: str(f.get("comment")) ?? "" });
  if (error) redirect(`/pilotage/rapport?mois=${month}&erreur=${encodeURIComponent(error.message)}`);
  redirect(`/pilotage/rapport?mois=${month}&ok=signe`);
}
