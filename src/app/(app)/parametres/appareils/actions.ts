"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const back = (q: string): never => { revalidatePath("/parametres/appareils"); redirect(`/parametres/appareils?${q}`); };

export async function decideDevice(id: string, status: "autorise" | "revoque") {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_device", { p_device: id, p_status: status });
  back(error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${status}`);
}

export async function setPolicy(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_device_policy", { p_policy: String(f.get("policy") ?? "libre") });
  back(error ? `erreur=${encodeURIComponent(error.message)}` : "ok=politique");
}
