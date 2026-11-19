"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const back = (vue: string, err?: string | null): never => {
  revalidatePath("/pharmacie");
  redirect(`/pharmacie?vue=${vue}${err ? `&erreur=${encodeURIComponent(err)}` : "&ok=1"}`);
};

export async function receiveLot(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("receive_lot", {
    p_drug: str(f.get("drug_id")), p_lot: str(f.get("lot_number")) ?? "", p_expiry: str(f.get("expiry")),
    p_qty: toInt(f.get("quantity")), p_cost: toInt(f.get("unit_cost")), p_supplier: str(f.get("supplier")),
  });
  back("stock", error?.message);
}

export async function adjustLot(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const kind = str(f.get("kind")) ?? "ajustement";
  let delta = toInt(f.get("delta"));
  if (kind === "perime") delta = -Math.abs(delta || toInt(f.get("current")));
  const { error } = await supabase.rpc("adjust_lot", { p_lot: str(f.get("lot_id")), p_delta: delta, p_kind: kind, p_reason: str(f.get("reason")) ?? "" });
  back("stock", error?.message);
}

export async function saveDrug(f: FormData) {
  const staff = await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const id = str(f.get("id"));
  const row = {
    clinic_id: staff.clinic_id, dci: str(f.get("dci")) ?? "", name: str(f.get("name")), form: str(f.get("form")) ?? "comprimé",
    strength: str(f.get("strength")), unit: str(f.get("unit")) ?? "unité", atc: str(f.get("atc")),
    price: Math.max(0, toInt(f.get("price"))), reorder_level: Math.max(0, toInt(f.get("reorder_level"))),
    high_risk: f.get("high_risk") === "1", otc: f.get("otc") === "1",
    allergens: String(f.get("allergens") ?? "").split(",").map((x) => x.trim()).filter(Boolean),
    active: f.get("active") !== "0",
  };
  if (!row.dci) back("catalogue", "La DCI est obligatoire.");
  const { error } = id ? await supabase.from("drugs").update(row).eq("id", id) : await supabase.from("drugs").insert(row);
  back("catalogue", error?.code === "23505" ? "Ce médicament existe déjà sous cette forme et ce dosage." : error?.message);
}
