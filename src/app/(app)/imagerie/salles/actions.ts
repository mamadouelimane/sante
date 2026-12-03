"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const ROLES = ["admin", "imagerie", "medecin", "accueil"] as const;
const B = "/imagerie/salles";
const back = (error: { message: string } | null, ok: string) => { revalidatePath(B); revalidatePath("/imagerie/planning"); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };
const iso = (v: FormDataEntryValue | null) => { const s = str(v); return s ? new Date(s).toISOString() : null; };

export async function track(order: string, step: "arrived_at" | "started_at") {
  const staff = await requireRole([...ROLES]);
  const supabase = await createClient();
  const now = new Date().toISOString();
  const { data: cur } = await supabase.from("imaging_tracking").select("arrived_at").eq("order_id", order).maybeSingle();
  const row = { order_id: order, clinic_id: staff.clinic_id, updated_by: staff.id, arrived_at: step === "arrived_at" ? now : cur?.arrived_at ?? now, ...(step === "started_at" ? { started_at: now } : {}) };
  const { error } = await supabase.from("imaging_tracking").upsert(row);
  back(error, step === "arrived_at" ? "arrive" : "debut");
}
export async function declareDowntime(f: FormData) {
  const staff = await requireRole([...ROLES]);
  const { error } = await (await createClient()).from("imaging_downtimes").insert({ clinic_id: staff.clinic_id, device_id: str(f.get("device_id")), kind: str(f.get("kind")),
    starts_at: iso(f.get("starts_at")) ?? new Date().toISOString(), ends_at: iso(f.get("ends_at")), reason: str(f.get("reason")) });
  back(error && { message: error.message.includes("check") ? "La fin doit suivre le début" : error.message }, "indispo");
}
export async function endDowntime(id: string) {
  await requireRole([...ROLES]);
  const { error } = await (await createClient()).from("imaging_downtimes").update({ ends_at: new Date().toISOString() }).eq("id", id).is("ends_at", null);
  back(error, "remis");
}
export async function reassign(order: string, f: FormData) {
  await requireRole([...ROLES]);
  const { error } = await (await createClient()).rpc("imaging_reassign", { p_order: order, p_device: str(f.get("device_id")), p_at: iso(f.get("at")) });
  back(error, "reprogramme");
}
