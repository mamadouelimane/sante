"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import type { Role } from "@/lib/types";
import { parseParams } from "@/lib/lab";

const ROLES: Role[] = ["admin", "medecin", "infirmier", "accueil", "labo", "caisse"];
function back(path: string, err?: string | null): never {
  revalidatePath(path);
  redirect(err ? `${path}?erreur=${encodeURIComponent(err)}` : `${path}?ok=1`);
}

export async function updateClinic(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("clinics").update({
    name: str(f.get("name")) ?? staff.clinic.name, address: str(f.get("address")), phone: str(f.get("phone")),
    email: str(f.get("email")), logo_url: str(f.get("logo_url")),
  }).eq("id", staff.clinic_id);
  back("/parametres", error?.message);
}

// ---- départements
export async function saveDepartment(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", description: str(f.get("description")), active: f.get("active") !== "0" };
  const { error } = id ? await supabase.from("departments").update(row).eq("id", id) : await supabase.from("departments").insert(row);
  back("/parametres/departements", error?.code === "23505" ? "Ce département existe déjà." : error?.message);
}

// ---- services
export async function saveService(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", price: Math.max(0, toInt(f.get("price"))), department_id: str(f.get("department_id")), active: f.get("active") !== "0" };
  const { error } = id ? await supabase.from("services").update(row).eq("id", id) : await supabase.from("services").insert(row);
  back("/parametres/services", error?.message);
}

// ---- forfaits
export async function savePackage(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", price: Math.max(0, toInt(f.get("price"))), active: f.get("active") !== "0" };
  const res = id ? await supabase.from("packages").update(row).eq("id", id).select("id").single() : await supabase.from("packages").insert(row).select("id").single();
  if (res.error) back("/parametres/forfaits", res.error.message);
  const pid = res.data!.id;
  const services = f.getAll("services").map(String);
  await supabase.from("package_services").delete().eq("package_id", pid);
  if (services.length) await supabase.from("package_services").insert(services.map((s) => ({ package_id: pid, service_id: s, clinic_id: staff.clinic_id })));
  back("/parametres/forfaits");
}

// ---- examens : une ligne par paramètre « Nom | unité | min | max »
export async function saveLabTest(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { clinic_id: staff.clinic_id, name: str(f.get("name")) ?? "", price: Math.max(0, toInt(f.get("price"))), parameters: parseParams(String(f.get("parameters") ?? "")), active: f.get("active") !== "0" };
  const { error } = id ? await supabase.from("lab_tests").update(row).eq("id", id) : await supabase.from("lab_tests").insert(row);
  back("/parametres/examens", error?.message);
}

/** Catalogue de départ courant au Sénégal : prix indicatifs, à ajuster. */
export async function seedCatalog() {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const c = staff.clinic_id;
  const { data: deps } = await supabase.from("departments").upsert(
    ["Médecine générale", "Pédiatrie", "Gynécologie-obstétrique", "Laboratoire", "Soins infirmiers"].map((name) => ({ clinic_id: c, name })),
    { onConflict: "clinic_id,name" }).select("id, name");
  const dep = (n: string) => deps?.find((d) => d.name === n)?.id ?? null;
  await supabase.from("services").insert([
    { name: "Pansement simple", price: 3000, department_id: dep("Soins infirmiers") },
    { name: "Injection", price: 1500, department_id: dep("Soins infirmiers") },
    { name: "Perfusion", price: 5000, department_id: dep("Soins infirmiers") },
    { name: "Échographie obstétricale", price: 15000, department_id: dep("Gynécologie-obstétrique") },
    { name: "Consultation prénatale (CPN)", price: 5000, department_id: dep("Gynécologie-obstétrique") },
    { name: "Électrocardiogramme (ECG)", price: 10000, department_id: dep("Médecine générale") },
  ].map((s) => ({ ...s, clinic_id: c })));
  await supabase.from("lab_tests").insert([
    { name: "Numération formule sanguine (NFS)", price: 6000, parameters: parseParams("Globules blancs | 10³/µL | 4 | 10\nGlobules rouges | 10⁶/µL | 4 | 5,5\nHémoglobine | g/dL | 12 | 16\nHématocrite | % | 36 | 46\nPlaquettes | 10³/µL | 150 | 400") },
    { name: "Goutte épaisse (paludisme)", price: 2000, parameters: parseParams("Résultat\nDensité parasitaire | /µL") },
    { name: "TDR paludisme", price: 1500, parameters: parseParams("Résultat") },
    { name: "Glycémie à jeun", price: 2000, parameters: parseParams("Glycémie | g/L | 0,7 | 1,1") },
    { name: "Créatinine", price: 3000, parameters: parseParams("Créatinine | mg/L | 6 | 12") },
    { name: "Transaminases (ASAT/ALAT)", price: 6000, parameters: parseParams("ASAT | UI/L | 0 | 40\nALAT | UI/L | 0 | 40") },
    { name: "Groupe sanguin / Rhésus", price: 3000, parameters: parseParams("Groupe\nRhésus") },
    { name: "Sérologie VIH", price: 3000, parameters: parseParams("Résultat") },
    { name: "Test de grossesse (β-hCG)", price: 3000, parameters: parseParams("Résultat") },
    { name: "Examen cytobactériologique des urines (ECBU)", price: 7000, parameters: parseParams("Leucocytes | /mm³ | 0 | 10\nHématies | /mm³ | 0 | 10\nCulture") },
  ].map((t) => ({ ...t, clinic_id: c })));
  back("/parametres");
}

// ---- personnel
export async function createStaff(f: FormData) {
  const staff = await requireRole(["admin"]);
  const email = str(f.get("email"));
  const password = String(f.get("password") ?? "");
  const role = String(f.get("role")) as Role;
  if (!email || password.length < 8 || !ROLES.includes(role)) back("/parametres/personnel", "Email, mot de passe (8 caractères min.) et rôle obligatoires.");
  let admin;
  try { admin = createServiceClient(); } catch (e) { back("/parametres/personnel", (e as Error).message); }
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) back("/parametres/personnel", error.message.includes("already") ? "Un compte existe déjà avec cet email." : error.message);
  const { error: e2 } = await admin.from("profiles").insert({
    id: data.user.id, clinic_id: staff.clinic_id, email, role,
    full_name: str(f.get("full_name")) ?? email, phone: str(f.get("phone")),
    department_id: str(f.get("department_id")), consultation_fee: Math.max(0, toInt(f.get("consultation_fee"))),
  });
  if (e2) { await admin.auth.admin.deleteUser(data.user.id); back("/parametres/personnel", e2.message); }
  back("/parametres/personnel");
}

export async function updateStaff(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const id = String(f.get("id"));
  const role = String(f.get("role")) as Role;
  if (id === staff.id && (role !== "admin" || f.get("active") === "0")) back("/parametres/personnel", "Vous ne pouvez pas retirer vos propres droits d'administrateur.");
  const { error } = await supabase.from("profiles").update({
    full_name: str(f.get("full_name")) ?? "", phone: str(f.get("phone")), role: ROLES.includes(role) ? role : "accueil",
    department_id: str(f.get("department_id")), consultation_fee: Math.max(0, toInt(f.get("consultation_fee"))), active: f.get("active") !== "0",
  }).eq("id", id);
  back("/parametres/personnel", error?.message);
}
