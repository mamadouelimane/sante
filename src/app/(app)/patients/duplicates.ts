"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { FRONT } from "@/lib/types";

export type Candidate = { id: string; file_number: string; first_name: string; last_name: string; birth_date: string | null; phone: string | null; score: number };

/** Recherche de doublons pendant la saisie (appelée par le formulaire). */
export async function checkDuplicates(input: { first_name: string; last_name: string; birth_date?: string; phone?: string; nin?: string; exclude?: string }): Promise<Candidate[]> {
  await requireRole(FRONT);
  if (!input.first_name?.trim() || !input.last_name?.trim()) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("find_duplicates", {
    p_first: input.first_name, p_last: input.last_name, p_birth: input.birth_date || null,
    p_phone: input.phone || null, p_nin: input.nin?.replace(/\s/g, "") || null, p_exclude: input.exclude ?? null,
  });
  return (data ?? []) as Candidate[];
}

export async function mergePatients(f: FormData) {
  await requireRole(["admin"]);
  const keep = str(f.get("keep"));
  const drop = String(f.get("pair") ?? "").split(",").find((x) => x && x !== keep) ?? null;
  const back = `/patients/doublons/fusion?a=${keep}&b=${drop}`;
  if (!keep || !drop) redirect("/patients/doublons");
  const supabase = await createClient();
  const { error } = await supabase.rpc("merge_patients", { p_keep: keep, p_drop: drop, p_reason: str(f.get("reason")) ?? "" });
  if (error) redirect(`${back}&erreur=${encodeURIComponent(error.message)}`);
  revalidatePath("/patients");
  redirect(`/patients/${keep}?ok=fusionne`);
}

export async function dismissPair(a: string, b: string) {
  const staff = await requireRole(["admin", "accueil"]);
  const supabase = await createClient();
  const [x, y] = a < b ? [a, b] : [b, a];
  await supabase.from("duplicate_dismissals").upsert({ clinic_id: staff.clinic_id, a: x, b: y, dismissed_by: staff.id });
  revalidatePath("/patients/doublons");
  redirect("/patients/doublons?ok=ecarte");
}
