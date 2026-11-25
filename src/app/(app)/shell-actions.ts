"use server";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { nameKey } from "@/lib/name-key";

export type PaletteHit = { id: string; name: string; sub: string; ward: string | null };

/** Recherche de la palette de commandes : patients de l'établissement (consultation inscrite au journal à l'ouverture du dossier). */
export async function paletteSearch(q: string): Promise<PaletteHit[]> {
  await getStaff();
  const safe = q.trim().replace(/[%,()]/g, " ").slice(0, 60);
  if (safe.length < 2) return [];
  const supabase = await createClient();
  const key = nameKey(safe);
  const words = safe.split(/\s+/).filter(Boolean);
  let query = supabase.from("patients").select("id, file_number, first_name, last_name, sex, birth_date, phone").limit(7);
  if (words.length > 1) query = query.ilike("last_name", `%${words[0]}%`).ilike("first_name", `%${words.slice(1).join(" ")}%`);
  else query = query.or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%${key.length > 1 ? `,last_key.eq.${key},first_key.eq.${key}` : ""}`);
  const { data } = await query;
  let rows = data ?? [];
  if (!rows.length && words.length > 1) {
    const { data: d2 } = await supabase.from("patients").select("id, file_number, first_name, last_name, sex, birth_date, phone").ilike("first_name", `%${words[0]}%`).ilike("last_name", `%${words.slice(1).join(" ")}%`).limit(7);
    rows = d2 ?? [];
  }
  const ids = rows.map((r) => r.id);
  const { data: stays } = ids.length ? await supabase.from("admissions").select("patient_id, bed:beds(number)").in("patient_id", ids).eq("status", "en_cours") : { data: [] };
  const ward = new Map((stays ?? []).map((s) => [s.patient_id, `lit ${(s.bed as unknown as { number: string } | null)?.number ?? "?"}`]));
  const age = (d: string | null) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 31_557_600_000) : null);
  return rows.map((r) => ({
    id: r.id, name: `${(r.last_name ?? "").toUpperCase()} ${r.first_name ?? ""}`.trim(),
    sub: [r.sex === "F" ? "F" : r.sex === "M" ? "H" : null, age(r.birth_date) !== null ? `${age(r.birth_date)} ans` : null, r.file_number, r.phone].filter(Boolean).join(" · "),
    ward: ward.get(r.id) ?? null,
  }));
}
