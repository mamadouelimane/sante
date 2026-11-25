"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const back = (id: string, q: string): never => { revalidatePath(`/urgences/${id}`); redirect(`/urgences/${id}?${q}`); };
const iso = (v: FormDataEntryValue | null) => { const s = str(v); if (!s) return null; const d = new Date(s.length === 16 ? `${s}:00Z` : s); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };

export async function activatePathway(er: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("er_pathway_activate", { p_er: er, p_kind: String(f.get("kind") ?? ""), p_onset: iso(f.get("onset_at")) });
  if (error) back(er, `erreur=${encodeURIComponent(error.message)}`);
  back(er, "ok=filiere");
}
export async function pathwayStep(er: string, pathway: string, stepKey: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("er_pathway_step", { p_pathway: pathway, p_step: stepKey, p_value: str(f.get("value")), p_note: str(f.get("note")) });
  if (error) back(er, `erreur=${encodeURIComponent(error.message)}`);
  back(er, "ok=etape");
}
export async function closePathway(er: string, pathway: string, f: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("er_pathway_close", { p_pathway: pathway, p_outcome: str(f.get("outcome")) });
  if (error) back(er, `erreur=${encodeURIComponent(error.message)}`);
  back(er, "ok=close");
}
