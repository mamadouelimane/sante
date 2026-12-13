"use server";

import { redirect } from "next/navigation";
import { str } from "@/lib/format";
import { getStaff, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { WARD_ROLES } from "@/lib/types";

export async function addTask(admission: string, form: FormData) {
  await requireRole(WARD_ROLES);
  const db = await createClient();
  const { error } = await db.rpc("create_discharge_task", {
    p_admission: admission, p_kind: str(form.get("kind")), p_summary: str(form.get("summary")),
    p_assignee: str(form.get("assignee")), p_due: str(form.get("due")),
  });
  redirect(`/lits/sorties/taches?${new URLSearchParams({ sejour: admission, ...(error ? { erreur: error.message } : { ok: "1" }) })}`);
}

export async function closeTask(task: string, admission: string | undefined, form: FormData) {
  await getStaff();
  const db = await createClient();
  const { error } = await db.rpc("close_discharge_task", { p_task: task, p_outcome: str(form.get("outcome")) });
  redirect(`/lits/sorties/taches?${new URLSearchParams({
    ...(admission ? { sejour: admission } : {}), ...(error ? { erreur: error.message } : { ok: "1" }),
  })}`);
}

export async function publishPlan(admission: string, expected: string | null, form: FormData) {
  await requireRole(["medecin"]);
  const db = await createClient();
  const withdraw = form.get("intent") === "withdraw";
  const instructions = str(form.get("instructions"));
  const { error } = !withdraw && !instructions ? { error: { message: "Saisissez les consignes validées." } } :
    await db.rpc("publish_discharge_plan", {
      p_admission: admission, p_expected: expected, p_instructions: withdraw ? null : instructions,
      p_followup: str(form.get("followup")), p_contact: str(form.get("contact")),
    });
  redirect(`/lits/sorties/taches?${new URLSearchParams({ sejour: admission, ...(error ? { erreur: error.message } : { ok: "1" }) })}`);
}
