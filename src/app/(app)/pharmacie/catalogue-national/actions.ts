"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const P = "/pharmacie/catalogue-national";
const go = (vue: string, q: string): never => redirect(`${P}?vue=${vue}&${q}`);
const enc = encodeURIComponent;

export async function addNational(code: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_national_drug", { p_code: code });
  const vue = String(f.get("vue") ?? "national"), q = String(f.get("q") ?? "");
  if (error) go(vue, `q=${enc(q)}&erreur=${enc(error.code === "23505" ? "Ce médicament existe déjà dans votre catalogue sous la même DCI, forme et dosage : reliez-le depuis l'onglet Correspondances." : error.message)}`);
  revalidatePath("/pharmacie");
  go(vue, `q=${enc(q)}&ok=ajoute`);
}

export async function linkDrug(drugId: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const code = String(f.get("code") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.from("drugs").update({ national_code: code || null }).eq("id", drugId);
  if (error) go("correspondances", `erreur=${enc(error.message)}`);
  go("correspondances", "ok=relie");
}

export async function autoLink() {
  await requireRole(["admin", "pharmacie"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("link_national_catalog");
  if (error) go("correspondances", `erreur=${enc(error.message)}`);
  go("correspondances", `ok=auto&n=${data ?? 0}`);
}

export async function alignPrices(f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const ids = f.getAll("ids").map(String).filter(Boolean);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("align_national_prices", { p_ids: ids.length ? ids : null });
  if (error) go("prix", `erreur=${enc(error.message)}`);
  revalidatePath("/pharmacie");
  go("prix", `ok=aligne&n=${data ?? 0}`);
}

/** Import du fichier national (opérateurs) : CSV « code;dci;dosage;forme;unite;atc;categorie;niveaux;prix_cession;prix_public ». */
export async function importCatalog(f: FormData) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data: op } = await supabase.rpc("is_platform_operator");
  if (!op) go("import", `erreur=${enc("Réservé aux opérateurs de la plateforme.")}`);
  const file = f.get("file") as File | null;
  const label = String(f.get("label") ?? "").trim();
  if (!file || !file.size) go("import", `erreur=${enc("Choisissez le fichier CSV diffusé par la PNA.")}`);
  if (label.length < 3) go("import", `erreur=${enc("Indiquez le nom de la version (ex. « LNME 2027, prix PNA janvier »).")}`);
  const text = (await file!.text()).replace(/^﻿/, "");
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const head = lines.shift()!.toLowerCase().split(/[;,]/).map((h) => h.trim());
  const need = ["code", "dci", "dosage", "forme", "unite", "atc", "categorie", "niveaux", "prix_cession", "prix_public"];
  const missing = need.filter((n) => !head.includes(n));
  if (missing.length) go("import", `erreur=${enc(`Colonnes manquantes : ${missing.join(", ")}.`)}`);
  const sep = text.includes(";") ? ";" : ",";
  const rows: Record<string, unknown>[] = [];
  const bad: number[] = [];
  lines.forEach((l, i) => {
    const c = l.split(sep).map((x) => x.trim());
    const g = (n: string) => c[head.indexOf(n)] ?? "";
    const pc = Number(g("prix_cession").replace(/\s/g, "")), pp = Number(g("prix_public").replace(/\s/g, ""));
    if (!g("code") || !g("dci") || !g("forme") || !g("unite") || !Number.isFinite(pc) || !Number.isFinite(pp) || pc < 0 || pp < 0) { bad.push(i + 2); return; }
    rows.push({ code: g("code"), dci: g("dci"), strength: g("dosage") === "-" || !g("dosage") ? null : g("dosage"), form: g("forme"), unit: g("unite"),
      atc: g("atc") === "-" || !g("atc") ? null : g("atc"), category: g("categorie") || "Autres", levels: g("niveaux").split(/[|,]/).map((x) => x.trim()).filter(Boolean),
      pna_price: Math.round(pc), public_price: Math.round(pp), active: true, updated_at: new Date().toISOString() });
  });
  if (bad.length) go("import", `erreur=${enc(`Lignes invalides : ${bad.slice(0, 10).join(", ")}${bad.length > 10 ? "…" : ""}. Rien n'a été importé.`)}`);
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await supabase.from("national_drugs").upsert(rows.slice(i, i + 200), { onConflict: "code" });
    if (error) go("import", `erreur=${enc(error.message)}`);
  }
  // les références absentes du nouveau fichier sont retirées (les établissements gardent leurs médicaments)
  const codes = rows.map((r) => r.code as string);
  await supabase.from("national_drugs").update({ active: false }).not("code", "in", `(${codes.map((c) => `"${c.replace(/"/g, "")}"`).join(",")})`);
  await supabase.from("national_catalog_versions").insert({ label, official: f.get("official") === "1", items: rows.length });
  revalidatePath(P);
  go("import", `ok=importe&n=${rows.length}`);
}

export async function createPnaOrder(f: FormData) {
  await requireRole(["admin", "pharmacie", "achats"]);
  const items = [...f.entries()].filter(([k, v]) => k.startsWith("q_") && Number(v) > 0).map(([k, v]) => ({ code: k.slice(2), quantity: Math.round(Number(v)) }));
  if (!items.length) go("commande", `erreur=${encodeURIComponent("Indiquez au moins une quantité.")}`);
  const { data, error } = await (await createClient()).rpc("create_pna_order", { p_items: items, p_notes: String(f.get("notes") ?? "") || null });
  if (error) go("commande", `erreur=${encodeURIComponent(error.message)}`);
  redirect(`/achats/commandes/${data}?ok=pna`);
}
