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

export async function setBiometrics(f: FormData) {
  const staff = await requireRole(["admin"]);
  const mode = String(f.get("biometric_mode"));
  const url = String(f.get("biometric_agent_url") ?? "").trim() || "http://127.0.0.1:7755";
  if (!["desactive", "simulation", "agent"].includes(mode)) back("erreur=mode");
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) back(`erreur=${encodeURIComponent("L'agent biométrique doit tourner sur le poste lui-même (127.0.0.1 ou localhost).")}`);
  const { createServiceClient } = await import("@/lib/supabase/server");
  const { error } = await createServiceClient().from("clinics").update({ biometric_mode: mode, biometric_agent_url: url }).eq("id", staff.clinic_id);
  back(error ? `erreur=${encodeURIComponent(error.message)}` : "ok=biometrie");
}
