"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { FACILITY_LEVEL, REGIONS } from "@/lib/national-view";

const err = (m: string): never => redirect(`/pilotage/national?erreur=${encodeURIComponent(m)}`);
const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); return s ? Number(s) : null; };

export async function saveFacilityProfile(f: FormData) {
  await requireRole(["admin"]);
  const region = str(f.get("region")), level = str(f.get("level"));
  if (region && !(REGIONS as readonly string[]).includes(region)) err("Région inconnue.");
  if (level && !FACILITY_LEVEL[level]) err("Niveau inconnu.");
  const lat = num(f.get("lat")), lng = num(f.get("lng"));
  if ((lat !== null && (!Number.isFinite(lat) || lat < 12 || lat > 17)) || (lng !== null && (!Number.isFinite(lng) || lng < -18 || lng > -11)))
    err("Coordonnées hors du Sénégal (latitude 12 à 17, longitude -18 à -11).");
  if ((lat === null) !== (lng === null)) err("Indiquez la latitude et la longitude, ou aucune des deux.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_facility_profile", {
    p_region: region, p_district: str(f.get("district")), p_level: level, p_lat: lat, p_lng: lng, p_share: f.get("share") === "on",
  });
  if (error) err(error.message);
  revalidatePath("/pilotage/national");
  redirect("/pilotage/national?ok=profil");
}
