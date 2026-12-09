"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function saveInventory(form: FormData) {
  await requireRole(["admin", "comptable"]);
  const db = await createClient();
  const value = (key: string) => String(form.get(key) ?? "").trim() || null;
  const campaign = value("campaign");
  const result = campaign ? await db.rpc("update_asset_inventory", {
    p_campaign: campaign, p_line: value("line"), p_result: value("result"),
    p_location: value("location"), p_note: value("note"), p_step: value("step"),
  }) : await db.rpc("open_asset_inventory", { p_label: value("label"), p_department: value("department") });
  const id = campaign ?? result.data;
  redirect(`/comptabilite/immobilisations/inventaires?${new URLSearchParams({
    ...(id ? { campagne: id } : {}), ...(result.error ? { erreur: result.error.message } : { ok: "1" }),
  })}`);
}
