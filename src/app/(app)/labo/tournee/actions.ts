"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

/** Tournée : les tubes cochés sont marqués prélevés (heure et préleveur tracés). */
export async function collectTubes(f: FormData) {
  await requireRole(["admin", "labo", "infirmier", "medecin"]);
  const supabase = await createClient();
  const ids = f.getAll("tube").map(String).filter(Boolean);
  const back = `/labo/tournee${f.get("unite") ? `?unite=${f.get("unite")}` : ""}`;
  if (!ids.length) redirect(`${back}${back.includes("?") ? "&" : "?"}erreur=${encodeURIComponent("Cochez les tubes prélevés.")}`);
  const failed: string[] = [];
  for (const id of ids) { const { error } = await supabase.rpc("lab_specimen_step", { p_specimen: id, p_step: "preleve" }); if (error) failed.push(error.message); }
  revalidatePath("/labo");
  const done = ids.length - failed.length;
  redirect(`${back}${back.includes("?") ? "&" : "?"}ok=${done}${failed.length ? `&erreur=${encodeURIComponent(`${failed.length} tube(s) non marqués : ${[...new Set(failed)].join(" ; ")}`)}` : ""}`);
}
