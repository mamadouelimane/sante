"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { ANTIBIOTICS } from "@/lib/micro";

export async function recordIsolate(f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const file = (str(f.get("file")) ?? "").toUpperCase();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", file).maybeSingle();
  if (!p) redirect(`/labo/microbiologie?erreur=${encodeURIComponent("Numéro de dossier introuvable.")}`);
  const results: Record<string, string> = {};
  ANTIBIOTICS.forEach((a, i) => { const v = String(f.get(`ab_${i}`) ?? ""); if (["S", "I", "R"].includes(v)) results[a] = v; });
  const { error } = await supabase.rpc("record_isolate", { p_patient: p!.id, p_order: str(f.get("order_id")), p_specimen: String(f.get("specimen") ?? "autre"), p_organism: str(f.get("organism")) ?? "", p_collected: str(f.get("collected")), p_results: results });
  if (error) redirect(`/labo/microbiologie?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/labo/microbiologie");
  redirect("/labo/microbiologie?ok=1");
}
