"use server";

import { redirect } from "next/navigation";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const ROOT = "/process/coordination";

export async function openCoordinationCase(departmentId: string, form: FormData) {
  await getStaff();
  const db = await createClient();
  const { data, error } = await db.rpc("open_coordination_case", {
    p_department: departmentId,
    p_workflow: String(form.get("workflow") ?? ""),
    p_reference: String(form.get("reference") ?? ""),
    p_assignee: String(form.get("assignee") ?? ""),
    p_due: String(form.get("due") ?? "") || null,
  });
  if (error) redirect(`${ROOT}?service=${encodeURIComponent(departmentId)}&erreur=${encodeURIComponent(error.message)}`);
  redirect(`${ROOT}/${data}`);
}

export async function moveCoordinationCase(id: string, revision: number, event: string, form: FormData) {
  await getStaff();
  const db = await createClient();
  const { error } = await db.rpc("advance_coordination_case", {
    p_case: id, p_revision: revision, p_event: event, p_reason: String(form.get("reason") ?? ""),
  });
  if (error) redirect(`${ROOT}/${id}?erreur=${encodeURIComponent(error.message)}`);
  redirect(`${ROOT}/${id}`);
}

export async function transferCoordinationCase(id: string, revision: number, form: FormData) {
  await getStaff();
  const db = await createClient();
  const { error } = await db.rpc("transfer_coordination_case", {
    p_case: id, p_revision: revision, p_assignee: String(form.get("assignee") ?? ""),
  });
  if (error) redirect(`${ROOT}/${id}?erreur=${encodeURIComponent(error.message)}`);
  redirect(ROOT);
}
