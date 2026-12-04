"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const MGR = ["admin", "direction", "technique"] as const;
const msg = (s: string) => encodeURIComponent(s);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const d = (f: FormData, k: string) => (ISO.test(String(f.get(k) ?? "")) ? String(f.get(k)) : null);
const n = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").replace(/\s/g, "").replace(",", "."); return v === "" ? null : Number(v); };
const fail = (p: string, e: string): never => redirect(`${p}${p.includes("?") ? "&" : "?"}erreur=${msg(e)}`);
const done = (p: string): never => { revalidatePath(p.split("?")[0]); redirect(`${p}${p.includes("?") ? "&" : "?"}ok=1`); };

export async function addBuilding(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("re_buildings").insert({ clinic_id: s.clinic_id, code: (str(f.get("code")) ?? "").toUpperCase(), name: str(f.get("name")) ?? "", site: str(f.get("site")), built_year: n(f, "built_year"), levels: n(f, "levels"), ownership: String(f.get("ownership") ?? "propriete"), condition: String(f.get("condition") ?? "bon") });
  if (error) fail("/patrimoine", error.code === "23505" ? "Ce code de bâtiment existe déjà." : "Code et nom obligatoires.");
  done("/patrimoine");
}
export async function setBuildingCondition(id: string, f: FormData) {
  await requireRole([...MGR]); const db = await createClient();
  await db.from("re_buildings").update({ condition: String(f.get("condition")) }).eq("id", id); done("/patrimoine");
}
export async function addPremise(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("re_premises").insert({ clinic_id: s.clinic_id, building_id: String(f.get("building_id")), code: (str(f.get("code")) ?? "").toUpperCase(), name: str(f.get("name")) ?? "", level: str(f.get("level")), kind: String(f.get("kind")), area_m2: n(f, "area_m2"), department_id: str(f.get("department_id")) });
  if (error) fail("/patrimoine/locaux", error.code === "23505" ? "Ce code de local existe déjà dans le bâtiment." : "Code, nom et surface (positive) obligatoires.");
  done("/patrimoine/locaux");
}
export async function assignPremise(id: string, f: FormData) {
  await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("re_premises").update({ department_id: str(f.get("department_id")), status: String(f.get("status")) }).eq("id", id);
  if (error) fail("/patrimoine/locaux", error.message); done("/patrimoine/locaux");
}
export async function addWork(f: FormData) {
  const s = await requireRole([...MGR]); const db = await createClient();
  const prem = str(f.get("premise_id"));
  let building = str(f.get("building_id"));
  if (prem && !building) { const { data } = await db.from("re_premises").select("building_id").eq("id", prem).single(); building = data?.building_id ?? null; }
  const { data, error } = await db.from("re_works").insert({ clinic_id: s.clinic_id, number: "", building_id: building, premise_id: prem, title: str(f.get("title")) ?? "", kind: String(f.get("kind")), contractor: str(f.get("contractor")), budget: n(f, "budget") ?? 0, funding: str(f.get("funding")), planned_start: d(f, "planned_start"), planned_end: d(f, "planned_end") }).select("id").single();
  if (error) fail("/patrimoine/travaux", error.message.includes("check") ? "Intitulé obligatoire, fin après le début, montants positifs." : error.message);
  redirect(`/patrimoine/travaux/${data!.id}`);
}
export async function updateWork(id: string, f: FormData) {
  await requireRole([...MGR]); const db = await createClient();
  const { error } = await db.from("re_works").update({ status: String(f.get("status")), progress: n(f, "progress") ?? 0, spent: n(f, "spent") ?? 0, budget: n(f, "budget") ?? 0, planned_end: d(f, "planned_end"), notes: str(f.get("notes")) }).eq("id", id);
  if (error) fail(`/patrimoine/travaux/${id}`, error.message.includes("check") ? "Avancement entre 0 et 100 %, montants positifs." : error.message.split("\n")[0]);
  done(`/patrimoine/travaux/${id}`);
}
