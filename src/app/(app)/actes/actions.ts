"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

type Ctx = { patientId: string; admissionId: string | null; visitId: string | null; back: string };
const go = (back: string, q: string): never => redirect(`${back}${back.includes("?") ? "&" : "?"}${q}`);

export async function recordAct(ctx: Ctx, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_act", { p_patient: ctx.patientId, p_act: str(f.get("act")), p_qty: Number(f.get("qty")) || 1, p_admission: ctx.admissionId, p_visit: ctx.visitId, p_note: str(f.get("note")) });
  if (error) go(ctx.back, `erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(ctx.back.split("?")[0]);
  go(ctx.back, "ok=acte");
}

export async function cancelAct(back: string, id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_act", { p_id: id, p_reason: str(f.get("reason")) });
  if (error) go(back, `erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(back.split("?")[0]);
  go(back, "ok=acte_annule");
}
