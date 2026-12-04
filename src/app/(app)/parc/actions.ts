"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const MGR = ["admin", "direction", "technique"] as const;
const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const d = (f: FormData, k: string) => (ISO.test(String(f.get(k) ?? "")) ? String(f.get(k)) : null);
const n = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").replace(/\s/g, "").replace(",", "."); return v === "" ? null : Number(v); };
const fail = (p: string, e: string): never => redirect(`${p}${p.includes("?") ? "&" : "?"}erreur=${msg(e)}`);
const done = (p: string): never => { revalidatePath(p.split("?")[0]); redirect(`${p}${p.includes("?") ? "&" : "?"}ok=1`); };

export async function addVehicle(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("vehicles").insert({ clinic_id: s.clinic_id, plate: (str(f.get("plate")) ?? "").toUpperCase(), kind: String(f.get("kind")), brand: str(f.get("brand")), model: str(f.get("model")), year: n(f, "year"), fuel: String(f.get("fuel") ?? "gasoil"), odometer: n(f, "odometer") ?? 0, insurance_until: d(f, "insurance_until"), inspection_until: d(f, "inspection_until"), service_every_km: n(f, "service_every_km"), last_service_km: n(f, "odometer") });
  if (error) fail("/parc", error.code === "23505" ? "Cette immatriculation existe déjà." : "Immatriculation obligatoire.");
  done("/parc");
}
export async function updateVehicle(id: string, f: FormData) {
  await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("vehicles").update({ status: String(f.get("status")), insurance_until: d(f, "insurance_until"), inspection_until: d(f, "inspection_until"), service_every_km: n(f, "service_every_km"), notes: str(f.get("notes")) }).eq("id", id);
  if (error) fail(`/parc/${id}`, error.message); done(`/parc/${id}`);
}
export async function addFuel(id: string, f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("vehicle_fuel").insert({ clinic_id: s.clinic_id, vehicle_id: id, filled_on: d(f, "filled_on") ?? undefined, liters: n(f, "liters"), amount: n(f, "amount") ?? 0, odometer: n(f, "odometer"), station: str(f.get("station")), voucher: str(f.get("voucher")) });
  if (error) fail(`/parc/${id}`, "Litres et montant obligatoires."); done(`/parc/${id}`);
}
export async function addService(id: string, f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("vehicle_services").insert({ clinic_id: s.clinic_id, vehicle_id: id, service_on: d(f, "service_on") ?? undefined, kind: String(f.get("kind")), odometer: n(f, "odometer"), cost: n(f, "cost") ?? 0, garage: str(f.get("garage")), description: str(f.get("description")) });
  if (error) fail(`/parc/${id}`, error.message); done(`/parc/${id}`);
}
export async function startTrip(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("vehicle_trips").insert({ clinic_id: s.clinic_id, number: "", vehicle_id: String(f.get("vehicle_id")), driver_id: str(f.get("driver_id")), purpose: str(f.get("purpose")) ?? "", destination: str(f.get("destination")), odometer_out: n(f, "odometer_out") });
  if (error) fail("/parc/missions", error.message.includes("purpose") ? "L'objet de la mission est obligatoire." : error.message.split("\n")[0]);
  done("/parc/missions");
}
export async function endTrip(id: string, f: FormData) {
  await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("vehicle_trips").update({ status: "termine", odometer_in: n(f, "odometer_in") }).eq("id", id);
  if (error) fail("/parc/missions", error.message.includes("odometer_in") || error.message.includes("check") ? "Le kilométrage au retour ne peut pas être inférieur à celui du départ." : error.message.split("\n")[0]);
  done("/parc/missions");
}
export async function addDriver(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("vehicle_drivers").insert({ clinic_id: s.clinic_id, full_name: str(f.get("full_name")) ?? "", phone: str(f.get("phone")), license_number: str(f.get("license_number")), license_categories: str(f.get("license_categories")), license_until: d(f, "license_until") });
  if (error) fail("/parc/conducteurs", "Nom du conducteur obligatoire."); done("/parc/conducteurs");
}
