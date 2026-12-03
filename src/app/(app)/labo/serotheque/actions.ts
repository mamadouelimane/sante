"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const enc = encodeURIComponent;

/** Ranger un tube en sérothèque par son code-barres, avec son emplacement (congélateur, portoir, case). */
export async function storeTube(f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const code = str(f.get("barcode"))?.toUpperCase(), place = str(f.get("location"));
  if (!code || !place) redirect(`/labo/serotheque?erreur=${enc("Code-barres et emplacement obligatoires.")}`);
  const { data: t } = await supabase.from("lab_specimens").select("id, status").eq("barcode", code!).maybeSingle();
  if (!t) redirect(`/labo/serotheque?erreur=${enc(`Tube ${code} introuvable.`)}`);
  if (!["recu", "analyse"].includes(t!.status)) redirect(`/labo/serotheque?erreur=${enc(`Tube ${code} non rangeable (${t!.status === "conserve" ? "déjà conservé" : t!.status}).`)}`);
  const { error } = await supabase.rpc("lab_specimen_step", { p_specimen: t!.id, p_step: "conserve", p_location: place });
  if (error) redirect(`/labo/serotheque?erreur=${enc(error.message)}`);
  revalidatePath("/labo/serotheque");
  redirect(`/labo/serotheque?ok=range&tube=${code}`);
}

/** Destruction en lot des tubes cochés (traçée tube par tube). */
export async function destroyTubes(f: FormData) {
  await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const ids = f.getAll("tube").map(String).filter(Boolean);
  const keep = str(f.get("back")) ?? "";
  if (!ids.length) redirect(`/labo/serotheque?${keep}&erreur=${enc("Cochez les tubes à détruire.")}`);
  let n = 0;
  for (const id of ids) { const { error } = await supabase.rpc("lab_specimen_step", { p_specimen: id, p_step: "detruit" }); if (!error) n++; }
  revalidatePath("/labo/serotheque");
  redirect(`/labo/serotheque?${keep}&ok=detruit&n=${n}`);
}
