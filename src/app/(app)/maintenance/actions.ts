"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { TECH } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const ot = (id: string, q: string) => redirect(`/maintenance/ot/${id}?${q}`);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);

/** Signalement d'une panne : ouvert à tout le personnel. */
export async function reportIssue(f: FormData) {
  const staff = await getStaff();
  const supabase = await createClient();
  const equipment = str(f.get("equipment_id"));
  const title = str(f.get("title"));
  if (!title) redirect(`/maintenance/signaler?erreur=${msg("Décrivez la panne en quelques mots.")}${equipment ? `&eq=${equipment}` : ""}`);
  const { data, error } = await supabase.from("work_orders").insert({
    clinic_id: staff.clinic_id, equipment_id: equipment, kind: "corrective",
    priority: ["urgente", "haute", "normale", "basse"].includes(String(f.get("priority"))) ? String(f.get("priority")) : "normale",
    title, description: str(f.get("description")), location: str(f.get("location")),
    equipment_down: f.get("equipment_down") === "1", reported_by: staff.id,
  }).select("id").single();
  if (error) redirect(`/maintenance/signaler?erreur=${msg(error.message)}`);
  redirect(`/maintenance/ot/${data!.id}?ok=signale`);
}

export async function updateWorkOrder(id: string, f: FormData) {
  await requireRole(TECH);
  const supabase = await createClient();
  const next = String(f.get("status") ?? "");
  const patch: Record<string, unknown> = { status: next };
  if (next === "pris_en_charge" || next === "attente_piece") {
    if (str(f.get("assigned_to"))) patch.assigned_to = str(f.get("assigned_to"));
    if (str(f.get("diagnosis"))) patch.diagnosis = str(f.get("diagnosis"));
  }
  if (next === "termine") {
    Object.assign(patch, {
      diagnosis: str(f.get("diagnosis")), action_taken: str(f.get("action_taken")),
      labor_hours: f.get("labor_hours") ? Number(String(f.get("labor_hours")).replace(",", ".")) : null,
      external_cost: Math.max(0, toInt(f.get("external_cost"))), external_provider: str(f.get("external_provider")),
      equipment_outcome: ["en_service", "hors_service"].includes(String(f.get("equipment_outcome"))) ? String(f.get("equipment_outcome")) : null,
    });
  }
  if (next === "annule") patch.cancel_reason = str(f.get("cancel_reason"));
  if (!["pris_en_charge", "attente_piece", "termine", "cloture", "annule"].includes(next)) ot(id, `erreur=${msg("Action inconnue.")}`);
  const { error } = await supabase.from("work_orders").update(patch).eq("id", id);
  if (error) ot(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/maintenance/ot/${id}`);
  ot(id, `ok=${next}`);
}

export async function addPartToOrder(id: string, f: FormData) {
  const staff = await requireRole(TECH);
  const supabase = await createClient();
  const { error } = await supabase.from("work_order_parts").insert({
    clinic_id: staff.clinic_id, work_order_id: id, part_id: str(f.get("part_id")), receipt_item_id: str(f.get("receipt_item_id")), quantity: Math.max(1, toInt(f.get("quantity"), 1)), created_by: staff.id,
  });
  if (error) ot(id, `erreur=${msg(error.message)}`);
  revalidatePath(`/maintenance/ot/${id}`);
  ot(id, "ok=piece");
}

export async function saveEquipment(f: FormData) {
  const staff = await requireRole(TECH);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = {
    inventory_number: str(f.get("inventory_number")), name: str(f.get("name")), category: String(f.get("category") ?? "biomedical"),
    criticality: Math.min(3, Math.max(1, toInt(f.get("criticality"), 2))), brand: str(f.get("brand")), model: str(f.get("model")),
    serial_number: str(f.get("serial_number")), location: str(f.get("location")), ward_id: str(f.get("ward_id")), department_id: str(f.get("department_id")), supplier: str(f.get("supplier")),
    acquired_on: date(f.get("acquired_on")), purchase_price: f.get("purchase_price") ? Math.max(0, toInt(f.get("purchase_price"))) : null,
    warranty_until: date(f.get("warranty_until")), lifetime_years: f.get("lifetime_years") ? toInt(f.get("lifetime_years")) : null,
    contract_id: str(f.get("contract_id")), notes: str(f.get("notes")),
  };
  if (!row.name) redirect(`/maintenance/equipements?erreur=${msg("Nom de l'équipement obligatoire.")}`);
  const { data, error } = id
    ? await supabase.from("equipment").update(row).eq("id", id).select("id").single()
    : await supabase.from("equipment").insert({ ...row, clinic_id: staff.clinic_id }).select("id").single();
  if (error) redirect(`${id ? `/maintenance/equipements/${id}` : "/maintenance/equipements"}?erreur=${msg(error.message.includes("equipment_inventory_idx") ? "Ce numéro d'inventaire existe déjà." : error.message)}`);
  revalidatePath("/maintenance/equipements");
  redirect(`/maintenance/equipements/${data!.id}?ok=${id ? "modifie" : "cree"}`);
}

export async function setEquipmentStatus(id: string, f: FormData) {
  await requireRole(TECH);
  const supabase = await createClient();
  const status = String(f.get("status"));
  const { error } = await supabase.from("equipment").update({ status, retired_reason: str(f.get("retired_reason")) }).eq("id", id);
  if (error) redirect(`/maintenance/equipements/${id}?erreur=${msg(error.message)}`);
  revalidatePath(`/maintenance/equipements/${id}`);
  redirect(`/maintenance/equipements/${id}?ok=statut`);
}

export async function addPlan(equipmentId: string, f: FormData) {
  const staff = await requireRole(TECH);
  const supabase = await createClient();
  const freq = toInt(f.get("frequency_days"));
  const first = date(f.get("next_due_on"));
  const { error } = await supabase.from("maintenance_plans").insert({
    clinic_id: staff.clinic_id, equipment_id: equipmentId, label: str(f.get("label")) ?? "Maintenance préventive",
    kind: String(f.get("kind") ?? "preventive"), frequency_days: freq, next_due_on: first,
    checklist: String(f.get("checklist") ?? "").split("\n").map((x) => x.trim()).filter(Boolean),
  });
  if (error) redirect(`/maintenance/equipements/${equipmentId}?erreur=${msg(error.message.includes("frequency") ? "Fréquence entre 1 et 1 825 jours." : error.message)}`);
  revalidatePath(`/maintenance/equipements/${equipmentId}`);
  redirect(`/maintenance/equipements/${equipmentId}?ok=plan`);
}

export async function togglePlan(equipmentId: string, planId: string, active: boolean) {
  await requireRole(TECH);
  const supabase = await createClient();
  await supabase.from("maintenance_plans").update({ active }).eq("id", planId);
  revalidatePath(`/maintenance/equipements/${equipmentId}`);
  redirect(`/maintenance/equipements/${equipmentId}?ok=plan`);
}

export async function saveContract(f: FormData) {
  const staff = await requireRole(TECH);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = {
    provider: str(f.get("provider")), kind: String(f.get("kind") ?? "preventive"), reference: str(f.get("reference")),
    starts_on: date(f.get("starts_on")), ends_on: date(f.get("ends_on")), annual_cost: Math.max(0, toInt(f.get("annual_cost"))),
    response_hours: f.get("response_hours") ? toInt(f.get("response_hours")) : null, contact: str(f.get("contact")), notes: str(f.get("notes")),
  };
  const { error } = id ? await supabase.from("maintenance_contracts").update(row).eq("id", id) : await supabase.from("maintenance_contracts").insert({ ...row, clinic_id: staff.clinic_id });
  if (error) redirect(`/maintenance/contrats?erreur=${msg(error.message.includes("check") ? "Vérifiez les dates du contrat." : error.message)}`);
  revalidatePath("/maintenance/contrats");
  redirect("/maintenance/contrats?ok=1");
}

export async function savePart(f: FormData) {
  const staff = await requireRole(TECH);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = { name: str(f.get("name")), reference: str(f.get("reference")), min_quantity: Math.max(0, toInt(f.get("min_quantity"))),
    unit_cost: Math.max(0, toInt(f.get("unit_cost"))), location: str(f.get("location")) };
  const { error } = id
    ? await supabase.from("spare_parts").update(row).eq("id", id)
    : await supabase.from("spare_parts").insert({ ...row, quantity: Math.max(0, toInt(f.get("quantity"))), clinic_id: staff.clinic_id });
  if (error) redirect(`/maintenance/pieces?erreur=${msg(error.message)}`);
  revalidatePath("/maintenance/pieces");
  redirect("/maintenance/pieces?ok=1");
}

export async function receiveParts(id: string, f: FormData) {
  await requireRole(TECH);
  const supabase = await createClient();
  const qty = toInt(f.get("quantity"));
  if (qty <= 0) redirect(`/maintenance/pieces?erreur=${msg("Quantité invalide.")}`);
  const { data: p } = await supabase.from("spare_parts").select("quantity").eq("id", id).single();
  const { error } = await supabase.from("spare_parts").update({ quantity: (p?.quantity ?? 0) + qty }).eq("id", id);
  if (error) redirect(`/maintenance/pieces?erreur=${msg(error.message)}`);
  revalidatePath("/maintenance/pieces");
  redirect("/maintenance/pieces?ok=entree");
}

export async function addPartCompatibility(form: FormData) {
  const staff = await requireRole(TECH);
  const db = await createClient();
  const { error } = await db.from("maintenance_part_compatibility").insert({
    clinic_id: staff.clinic_id, part_id: str(form.get("part_id")),
    brand: str(form.get("brand")), model: str(form.get("model")), evidence: str(form.get("evidence")),
  });
  redirect(`/maintenance/pieces?${new URLSearchParams(error ? { erreur: error.message } : { ok: "compatibilite" })}`);
}

export async function reserveOrderPart(order: string, form: FormData) {
  await requireRole(TECH);
  const db = await createClient();
  const { error } = await db.rpc("reserve_maintenance_part", {
    p_order: order, p_part: str(form.get("part_id")), p_quantity: toInt(form.get("quantity"), -1),
  });
  revalidatePath(`/maintenance/ot/${order}`);
  ot(order, error ? `erreur=${msg(error.message)}` : "ok=reservation");
}

export async function reviewMaintenanceRelease(order: string, approve: boolean, form: FormData) {
  await requireRole(TECH);
  const db = await createClient();
  const { error } = await db.rpc("maintenance_release_review", {
    p_order: order, p_approve: approve, p_evidence: str(form.get("evidence")),
  });
  revalidatePath(`/maintenance/ot/${order}`);
  ot(order, error ? `erreur=${msg(error.message)}` : "ok=visa");
}

export async function saveRepairStep(order: string, step: "test" | "purchase", form: FormData) {
  await requireRole(TECH);
  const db = await createClient();
  const result = step === "test"
    ? await db.rpc("record_repair_test", { p_order: order, p_detail: str(form.get("detail")) })
    : await db.rpc("request_repair_part", {
        p_order: order, p_part: str(form.get("part_id")), p_quantity: toInt(form.get("quantity")), p_reason: str(form.get("detail")),
      });
  revalidatePath(`/maintenance/ot/${order}`);
  ot(order, result.error ? `erreur=${msg(result.error.message)}` : "ok=etape");
}

export async function generatePreventiveOrders() {
  await requireRole(TECH);
  const db = await createClient();
  const { data, error } = await db.rpc("generate_preventive_orders");
  revalidatePath("/maintenance");
  redirect(`/maintenance/echeancier?${new URLSearchParams(error ? { erreur: error.message } : { crees: String(data ?? 0) })}`);
}
