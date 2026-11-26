"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";

const enc = encodeURIComponent;
const BASE = "/comptabilite/immobilisations";
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const ACC: Record<string, string> = { "2411": "2841", "2341": "2834", "2441": "2844", "2442": "2844", "245": "2845", "231": "2831", "213": "2813" };

export async function createAsset(f: FormData) {
  const staff = await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const account = String(f.get("account") ?? "2411");
  const acquired = date(f.get("acquired_on"));
  const opening = toInt(f.get("opening_depreciation"), 0);
  const { data, error } = await supabase.from("fixed_assets").insert({
    clinic_id: staff.clinic_id, label: str(f.get("label")) ?? "", account, dep_account: ACC[account] ?? "2841", department_id: str(f.get("department_id")),
    acquired_on: acquired, in_service_on: date(f.get("in_service_on")) ?? acquired, cost: toInt(f.get("cost"), 0), residual: toInt(f.get("residual"), 0),
    lifetime_months: 12 * toInt(f.get("lifetime_years"), 5), opening_depreciation: opening, opening_date: opening > 0 ? date(f.get("opening_date")) : null,
    subsidy: toInt(f.get("subsidy"), 0), acquisition_booked: f.get("booking") === "depense", created_by: staff.id,
  }).select("id").single();
  if (error) redirect(`${BASE}?erreur=${enc(error.code === "23514" ? "Montants ou dates incohérents (coût > 0, valeur résiduelle et amortissements antérieurs inférieurs au coût, mise en service après l'acquisition)" : error.message)}`);
  if (f.get("booking") === "integrer") {
    const { error: e2 } = await supabase.rpc("asset_integrate", { p_asset: data!.id });
    if (e2) redirect(`${BASE}/${data!.id}?erreur=${enc(e2.message)}`);
  }
  redirect(`${BASE}/${data!.id}?ok=${enc("Immobilisation enregistrée")}`);
}

export async function importFromMaintenance() {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_equipment_assets");
  redirect(`${BASE}?${error ? `erreur=${enc(error.message)}` : `ok=${enc(`${data ?? 0} équipement(s) repris de la maintenance : vérifiez-les, puis intégrez-les au bilan`)}`}`);
}

export async function integrateAsset(id: string) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.rpc("asset_integrate", { p_asset: id });
  revalidatePath(`${BASE}/${id}`);
  redirect(`${BASE}/${id}?${error ? `erreur=${enc(error.message)}` : `ok=${enc("Intégré au bilan")}`}`);
}

export async function integrateAll() {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { data } = await supabase.from("fixed_assets").select("id").is("integration_entry", null).eq("status", "en_service");
  let n = 0;
  for (const a of data ?? []) { const { error } = await supabase.rpc("asset_integrate", { p_asset: a.id }); if (error) redirect(`${BASE}?erreur=${enc(error.message)}`); n++; }
  redirect(`${BASE}?ok=${enc(`${n} immobilisation(s) intégrée(s) au bilan`)}`);
}

export async function postDepreciation(f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const m = /^\d{4}-\d{2}$/.test(String(f.get("mois"))) ? `${f.get("mois")}-01` : new Date().toISOString().slice(0, 8) + "01";
  const { data, error } = await supabase.rpc("post_depreciation", { p_month: m });
  const r = (data ?? {}) as { biens: number; montant: number };
  redirect(`${BASE}?${error ? `erreur=${enc(error.message)}` : `ok=${enc(r.biens ? `Dotations passées : ${r.biens} bien(s), ${r.montant.toLocaleString("fr-FR")} F CFA` : "Aucune dotation à passer pour ce mois")}`}`);
}

export async function disposeAsset(id: string, f: FormData) {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { error } = await supabase.rpc("asset_dispose", { p_asset: id, p_date: date(f.get("date")), p_price: toInt(f.get("price"), 0), p_kind: String(f.get("kind") ?? "rebut"), p_treasury: str(f.get("treasury")) });
  revalidatePath(`${BASE}/${id}`);
  redirect(`${BASE}/${id}?${error ? `erreur=${enc(error.message)}` : `ok=${enc("Sortie de l'actif comptabilisée")}`}`);
}

export async function postStockVariation() {
  await requireRole(ACCOUNTING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("post_stock_variation");
  const r = (data ?? {}) as { ecriture: string | null };
  redirect(`/comptabilite/stocks?${error ? `erreur=${enc(error.message)}` : `ok=${enc(r.ecriture ? "Écriture d'inventaire passée : stocks du bilan à jour" : "Stocks du bilan déjà à jour")}`}`);
}
