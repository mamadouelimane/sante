"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

export async function ackRisk(admissionId: string, signal: string, level: number, back: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("ack_risk", { p_admission: admissionId, p_signal: signal, p_level: level, p_note: String(f.get("note") ?? "") });
  revalidatePath("/soins/a-risque");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
