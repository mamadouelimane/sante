"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { ICD_SNOMED } from "@/lib/terminology";

const back = (q: string): never => redirect(`/parametres/terminologies?${q}`);

/** Valide ou rejette une correspondance CIM-10 → SNOMED CT ; « annuler » efface la décision. */
export async function reviewMapping(icd: string, decision: "valide" | "rejete" | "annuler", f: FormData) {
  await requireRole(["admin"]);
  const m = ICD_SNOMED.find((x) => x.icd === icd);
  if (!m) back("erreur=" + encodeURIComponent("Correspondance inconnue."));
  const supabase = await createClient();
  const { error } = decision === "annuler"
    ? await supabase.from("terminology_reviews").delete().eq("system", "snomed").eq("source_code", icd)
    : await supabase.from("terminology_reviews").upsert(
        { system: "snomed", source_code: icd, target_code: m!.sct, status: decision, note: str(f.get("note")), reviewed_at: new Date().toISOString() },
        { onConflict: "clinic_id,system,source_code" });
  if (error) back("erreur=" + encodeURIComponent(error.message));
  revalidatePath("/parametres/terminologies");
  back(`vue=snomed&ok=${decision}#${icd}`);
}

export async function fillAtc() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fill_atc_from_catalog");
  if (error) back("erreur=" + encodeURIComponent(error.message));
  revalidatePath("/parametres/terminologies");
  back(`atc=${data ?? 0}`);
}
