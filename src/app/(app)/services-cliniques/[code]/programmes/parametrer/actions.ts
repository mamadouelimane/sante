"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import type { Program } from "@/lib/care-programs";
import { isBuiltin, loadPrograms, type ProgramEntry } from "@/lib/care-programs-store";
import { buildProgram, slug, textToList } from "@/lib/care-programs-editor";

const page = (code: string, extra = "") => `/services-cliniques/${code}/programmes/parametrer${extra}`;
const done = (code: string, ok: string, extra = ""): never => { revalidatePath(`/services-cliniques/${code}`); redirect(page(code, `?ok=${ok}${extra}`)); };
const fail = (code: string, message: string, extra = ""): never => redirect(page(code, `?erreur=${encodeURIComponent(message)}${extra}`));
const strip = (p: ProgramEntry): Program => { const { services: _s, active: _a, origin: _o, ...def } = p; void _s; void _a; void _o; return def as Program; };

async function save(code: string, p: Program, services: string[], active = true) {
  const supabase = await createClient();
  const staff = await requireRole(["admin", "medecin"]);
  const { error } = await supabase.from("care_program_defs").upsert({
    clinic_id: staff.clinic_id, key: p.key, kind: p.kind, title: p.title, definition: p, services: [...new Set(services)].sort(), active, builtin: isBuiltin(p.key),
  }, { onConflict: "clinic_id,key" });
  if (error) fail(code, error.message);
}

/** Créer ou modifier un programme depuis l'éditeur. */
export async function saveProgram(code: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { all } = await loadPrograms(await createClient());
  const existing = String(f.get("key") ?? "");
  const prev = existing ? all[existing] : undefined;
  const kind = (prev?.kind ?? String(f.get("kind") ?? "")) as Program["kind"];
  if (!["suivi", "parcours", "depistage"].includes(kind)) fail(code, "Type de programme inconnu.");
  let key = prev?.key ?? slug(String(f.get("title") ?? ""));
  if (!prev) { if (key.length < 2) fail(code, "Donnez un titre au programme.", `&nouveau=${kind}`); let n = 2; const base = key.slice(0, 36); while (all[key]) key = `${base}_${n++}`; }
  let def: Program;
  try {
    def = buildProgram(kind, key, (k) => String(f.get(k) ?? ""), (k) => f.getAll(k).map(String), prev);
  } catch (e) { fail(code, (e as Error).message, prev ? `&programme=${prev.key}` : `&nouveau=${kind}`); }
  const others = textToList(String(f.get("services") ?? "")).map((x) => x.toUpperCase()).filter((x) => /^[A-Z0-9]{2,6}$/.test(x));
  await save(code, def!, [code, ...others]);
  done(code, prev ? "modifie" : "cree", `&programme=${key}`);
}

/** Retirer un programme de l'espace de ce service (il reste dans les autres). */
export async function removeFromService(code: string, key: string) {
  await requireRole(["admin", "medecin"]);
  const p = (await loadPrograms(await createClient())).all[key];
  if (!p) fail(code, "Programme introuvable.");
  await save(code, strip(p), p.services.filter((s) => s !== code), p.active);
  done(code, "retire");
}

/** Ajouter à ce service un programme existant (d'un autre service, ou retiré auparavant). */
export async function addToService(code: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const key = String(f.get("key") ?? "");
  const p = (await loadPrograms(await createClient())).all[key];
  if (!p) fail(code, "Choisissez un programme.");
  await save(code, strip(p), [...p.services, code], true);
  done(code, "ajoute");
}

/** Revenir au programme fourni (efface les modifications de l'établissement). */
export async function restoreBuiltin(code: string, key: string) {
  await requireRole(["admin", "medecin"]);
  if (!isBuiltin(key)) fail(code, "Ce programme a été créé par l'établissement.");
  const { error } = await (await createClient()).from("care_program_defs").delete().eq("key", key);
  if (error) fail(code, error.message);
  done(code, "retabli", `&programme=${key}`);
}

/** Supprimer un programme créé : effacé s'il n'a servi à personne, sinon archivé (les dossiers gardent leur historique). */
export async function deleteProgram(code: string, key: string) {
  await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  if (isBuiltin(key)) fail(code, "Un programme fourni ne se supprime pas : retirez-le du service.");
  const [{ count: a }, { count: b }] = await Promise.all([
    supabase.from("care_followups").select("id", { count: "exact", head: true }).eq("program", key),
    supabase.from("care_procedures").select("id", { count: "exact", head: true }).eq("program", key),
  ]);
  const { error } = (a ?? 0) + (b ?? 0) > 0
    ? await supabase.from("care_program_defs").update({ active: false }).eq("key", key)
    : await supabase.from("care_program_defs").delete().eq("key", key);
  if (error) fail(code, error.message);
  done(code, (a ?? 0) + (b ?? 0) > 0 ? "archive" : "supprime");
}
