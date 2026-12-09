"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";

function outcome(path: string, error: { message: string } | null): never {
  redirect(error ? `${path}?erreur=${encodeURIComponent(error.message)}` : `${path}?ok=1`);
}

export async function installDsi() {
  await requireRole(["admin"]);
  const db = await createClient();
  const { error } = await db.rpc("setup_dsi");
  outcome("/parametres/dsi", error);
}

export async function assignDsi(form: FormData) {
  await requireRole(["admin"]);
  const end = String(form.get("end") ?? "");
  const endDate = end ? new Date(`${end}T00:00:00Z`) : null;
  if (endDate && !Number.isFinite(endDate.getTime())) outcome("/parametres/dsi", { message: "Date de fin invalide." });
  if (endDate) endDate.setUTCDate(endDate.getUTCDate() + 1);
  const db = await createClient();
  const { error } = await db.rpc("grant_dsi_role", {
    p_profile: String(form.get("profile")), p_role: String(form.get("role")),
    p_department: String(form.get("department") ?? "") || null, p_ends: endDate?.toISOString() ?? null,
  });
  outcome("/parametres/dsi", error);
}

export async function revokeDsi(form: FormData) {
  await requireRole(["admin"]);
  const db = await createClient();
  const { error } = await db.rpc("revoke_dsi_role", { p_id: String(form.get("id")) });
  outcome("/parametres/dsi", error);
}

export async function createDsiRecord(form: FormData) {
  const staff = await getStaff();
  const db = await createClient();
  const { data, error } = await db.rpc("open_dsi_record", {
    p_area: String(form.get("area")), p_department: String(form.get("department") ?? "") || staff.department_id || null,
    p_title: String(form.get("title")), p_details: String(form.get("details")),
  });
  outcome(error ? "/dsi" : `/dsi/${data}`, error);
}

export async function updateDsiRecord(id: string, form: FormData) {
  await getStaff();
  const db = await createClient();
  const { error } = await db.rpc("advance_dsi_record", {
    p_id: id, p_status: String(form.get("status")), p_reason: String(form.get("reason")),
  });
  outcome(`/dsi/${id}`, error);
}
