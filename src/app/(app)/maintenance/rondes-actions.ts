"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);

/** Lignes « Libellé ; unité ; min ; max » (mesure) ou « Libellé » seul (contrôle conforme / non conforme). */
export async function createRound(f: FormData) {
  const staff = await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const back = (e: string) => redirect(`/maintenance/rondes?erreur=${msg(e)}`);
  const name = str(f.get("name"));
  const lines = String(f.get("items") ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!name || name.length < 3) back("Nom de la ronde obligatoire.");
  if (!lines.length) back("Indiquez au moins un point à relever.");
  const num = (s?: string) => { const v = (s ?? "").replace(",", ".").trim(); return v === "" ? null : Number(v); };
  const items = lines.map((l, i) => {
    const [label, unit, min, max] = l.split(";").map((x) => x.trim());
    const lo = num(min), hi = num(max);
    if ((lo !== null && !Number.isFinite(lo)) || (hi !== null && !Number.isFinite(hi))) back(`Ligne ${i + 1} : bornes illisibles.`);
    const mesure = lo !== null || hi !== null;
    return { position: i + 1, label, kind: mesure ? "mesure" : "controle", unit: mesure ? unit || null : null, min_value: lo, max_value: hi };
  });
  const { data: t, error } = await supabase.from("round_templates").insert({ clinic_id: staff.clinic_id, name, frequency: String(f.get("frequency") ?? "quotidienne"), location: str(f.get("location")), equipment_id: str(f.get("equipment_id")) }).select("id").single();
  if (error) back(error.message);
  const { error: e2 } = await supabase.from("round_items").insert(items.map((x) => ({ ...x, clinic_id: staff.clinic_id, template_id: t!.id })));
  if (e2) { await supabase.from("round_templates").delete().eq("id", t!.id); back(e2.message.includes("check") ? "Une borne minimale dépasse la borne maximale." : e2.message); }
  revalidatePath("/maintenance/rondes");
  redirect(`/maintenance/rondes/${t!.id}`);
}

export async function submitRound(id: string, itemIds: string[], f: FormData) {
  await requireRole(["admin", "technique"]);
  const supabase = await createClient();
  const values = itemIds.map((item) => ({ item, value: String(f.get(`v_${item}`) ?? "").replace(",", ".").trim(), ok: f.get(`ok_${item}`) === "oui" ? "true" : f.get(`ok_${item}`) === "non" ? "false" : "", comment: String(f.get(`c_${item}`) ?? "") }));
  const { data, error } = await supabase.rpc("submit_round", { p_template: id, p_values: values, p_notes: str(f.get("notes")) });
  if (error) redirect(`/maintenance/rondes/${id}?erreur=${msg(error.message)}`);
  const { data: r } = await supabase.from("round_runs").select("anomalies").eq("id", data as string).single();
  revalidatePath("/maintenance/rondes");
  redirect(`/maintenance/rondes/${id}?faite=${r?.anomalies ?? 0}`);
}
