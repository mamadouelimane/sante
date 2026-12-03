"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const B = "/hygiene/environnement";
const back = (error: { message: string } | null, ok: string) => { revalidatePath(B); redirect(`${B}?${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`); };

export async function addSample(f: FormData) {
  const staff = await requireRole(["admin", "qualite", "medecin"]);
  const { error } = await (await createClient()).from("env_samples").insert({ clinic_id: staff.clinic_id, kind: str(f.get("kind")), location: str(f.get("location")), zone_id: str(f.get("zone_id")), sampled_on: str(f.get("sampled_on")) });
  back(error && { message: "Lieu du prélèvement obligatoire" }, "preleve");
}
export async function setResult(id: string, f: FormData) {
  await requireRole(["admin", "qualite", "medecin"]);
  const conform = String(f.get("conform"));
  if (conform === "non" && !str(f.get("action"))) back({ message: "Action corrective obligatoire pour un résultat non conforme" }, "");
  const { error } = await (await createClient()).from("env_samples").update({ result: str(f.get("result")), conform: conform === "oui", action: str(f.get("action")) }).eq("id", id);
  back(error, "resultat");
}
export async function actionDone(id: string) {
  await requireRole(["admin", "qualite", "medecin", "technique"]);
  const { error } = await (await createClient()).from("env_samples").update({ action_done_on: new Date().toISOString().slice(0, 10) }).eq("id", id);
  back(error, "action");
}
