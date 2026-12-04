"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/server";
import { seedDemoTeams } from "@/lib/demo-teams.mjs";

/** Établissement de démonstration : tarifs, unités et équipes fictives des services de soins (par lots de 25 agents). */
export async function fillDemoServices() {
  const me = await requireRole(["admin"]);
  if (!me.clinic?.is_demo) redirect("/services-cliniques?erreur=" + encodeURIComponent("Réservé à l'établissement de démonstration."));
  const admin = createServiceClient();
  const { error } = await admin.rpc("seed_demo_services", { p_clinic: me.clinic_id });
  if (error) redirect("/services-cliniques?erreur=" + encodeURIComponent(error.message));
  let r: { created: number; remaining: number };
  try { r = await seedDemoTeams(admin, me.clinic_id, { limit: 25 }); }
  catch (e) { redirect("/services-cliniques?erreur=" + encodeURIComponent((e as Error).message)); }
  revalidatePath("/services-cliniques");
  redirect(`/services-cliniques?demo=${r!.created}&reste=${r!.remaining}`);
}
