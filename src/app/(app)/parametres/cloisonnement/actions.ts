"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { WS } from "@/lib/workspaces";
import type { WorkspaceKey } from "@/lib/workspaces";

const P = "/parametres/cloisonnement";
const end = (e: { message: string } | null, ok = "1") => { revalidatePath(P); redirect(`${P}?${e ? `erreur=${encodeURIComponent(e.message)}` : `ok=${ok}`}`); };

export async function saveScopeMode(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_scope_mode", { p_mode: String(f.get("mode") ?? "") });
  end(error, "mode");
}

export async function saveClinicStyle(f: FormData) {
  const staff = await requireRole(["admin"]);
  const v = String(f.get("style") ?? "");
  if (!["gravity", "expanse", "epic"].includes(v)) end({ message: "Style inconnu" });
  const supabase = await createClient();
  const { error } = await supabase.from("clinics").update({ ui_style: v }).eq("id", staff.clinic_id);
  revalidatePath("/", "layout");
  end(error, "style");
}

export async function saveWorkspaces(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  for (const id of f.getAll("user").map(String)) {
    const ws = f.getAll(`ws_${id}`).map(String).filter((k) => WS.has(k as WorkspaceKey));
    const { error } = await supabase.from("profiles").update({ workspaces: ws }).eq("id", id);
    if (error) end(error);
  }
  end(null, "espaces");
}
