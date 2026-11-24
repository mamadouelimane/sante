"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);

export async function openInventory(f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_inventory", { p_kind: String(f.get("kind") ?? "stock"), p_scope: str(f.get("scope")) });
  if (error) redirect(`/achats/inventaires?erreur=${msg(error.message)}`);
  redirect(`/achats/inventaires/${data}?ok=ouvert`);
}

/** Enregistre en une fois toutes les lignes saisies (champ « n_<id> » pour un comptage, « p_<id> » et « l_<id> » pour le matériel). */
export async function saveCounts(id: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  for (const [k, v] of f.entries()) {
    const raw = String(v).trim();
    if (!raw) continue;
    let error = null;
    if (k.startsWith("n_")) {
      const n = Number(raw.replace(",", "."));
      if (!Number.isFinite(n) || n < 0) redirect(`/achats/inventaires/${id}?erreur=${msg("Quantité comptée invalide")}`);
      ({ error } = await supabase.rpc("count_line", { p_line: k.slice(2), p_counted: n, p_presence: null, p_location: null }));
    } else if (k.startsWith("p_")) {
      ({ error } = await supabase.rpc("count_line", { p_line: k.slice(2), p_counted: null, p_presence: raw, p_location: str(f.get(`l_${k.slice(2)}`)) }));
    }
    if (error) redirect(`/achats/inventaires/${id}?erreur=${msg(error.message)}`);
  }
  revalidatePath(`/achats/inventaires/${id}`);
  redirect(`/achats/inventaires/${id}?ok=compte`);
}

export async function validateInventory(id: string, f: FormData) {
  await getStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("validate_inventory", { p_count: id, p_note: str(f.get("note")) });
  if (error) redirect(`/achats/inventaires/${id}?erreur=${msg(error.message)}`);
  const r = data as { ajustements: number; absents: number };
  revalidatePath(`/achats/inventaires/${id}`);
  redirect(`/achats/inventaires/${id}?ok=valide&ajustements=${r.ajustements}&absents=${r.absents}`);
}
