"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { LAB_ROLES } from "@/lib/types";

export async function markCollected(id: string) {
  await requireRole(LAB_ROLES);
  const supabase = await createClient();
  await supabase.from("lab_orders").update({ status: "prelevee" }).eq("id", id).eq("status", "demandee");
  revalidatePath(`/labo/${id}`);
  redirect(`/labo/${id}`);
}

export async function saveResults(id: string, f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const results: Record<string, Record<string, string>> = {};
  for (const [k, v] of f.entries()) {
    const m = /^r__(.+?)__(.+)$/.exec(k);
    if (m && String(v).trim()) (results[m[1]] ??= {})[m[2]] = String(v).trim();
  }
  const validate = f.get("validate") === "1";
  const { error } = await supabase.from("lab_results").upsert({
    order_id: id, clinic_id: staff.clinic_id, results, comment: str(f.get("comment")),
    ...(validate ? { validated_by: staff.id, validated_at: new Date().toISOString() } : {}),
  });
  if (error) redirect(`/labo/${id}?erreur=${encodeURIComponent(error.message)}`);
  await supabase.from("lab_orders").update({ status: validate ? "validee" : "resultats" }).eq("id", id);
  revalidatePath(`/labo/${id}`);
  redirect(`/labo/${id}?ok=${validate ? "valide" : "enregistre"}`);
}

export async function cancelOrder(id: string) {
  await requireRole(LAB_ROLES);
  const supabase = await createClient();
  await supabase.from("lab_orders").update({ status: "annulee" }).eq("id", id).neq("status", "validee");
  redirect("/labo");
}
