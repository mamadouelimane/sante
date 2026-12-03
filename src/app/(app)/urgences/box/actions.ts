"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;
const CARE = ["admin", "medecin", "infirmier"] as const;
const back = (error: { message: string; code?: string } | null, ok: string) => {
  revalidatePath("/urgences/box"); revalidatePath("/urgences");
  redirect(`/urgences/box?${error ? `erreur=${enc(error.code === "23505" ? "Ce box est déjà occupé." : error.message)}` : `ok=${ok}`}`);
};

export async function assignBox(visit: string, f: FormData) {
  await requireRole([...CARE]);
  const box = str(f.get("box_id"));
  const { error } = await (await createClient()).from("er_visits").update({ box_id: box }).eq("id", visit).neq("status", "sorti");
  back(error, box ? "box" : "libere");
}
export async function setWaiting(visit: string, f: FormData) {
  await requireRole([...CARE]);
  const { error } = await (await createClient()).from("er_visits").update({ waiting_for: str(f.get("waiting_for")) }).eq("id", visit);
  back(error, "attente");
}
export async function setFastTrack(visit: string, on: boolean) {
  await requireRole([...CARE]);
  const supabase = await createClient();
  const { data: v } = await supabase.from("er_visits").select("triage").eq("id", visit).maybeSingle();
  // circuit court réservé aux niveaux de tri 4 et 5
  if (on && !(v && [4, 5].includes(v.triage ?? 0))) redirect(`/urgences/box?erreur=${enc("Circuit court réservé aux niveaux de tri 4 et 5.")}`);
  const { error } = await supabase.from("er_visits").update({ fast_track: on }).eq("id", visit);
  back(error, on ? "circuit_court" : "circuit_normal");
}
export async function addBox(f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).from("er_boxes").insert({ name: str(f.get("name")), zone: str(f.get("zone")) ?? "box" });
  back(error, "nouveau_box");
}
