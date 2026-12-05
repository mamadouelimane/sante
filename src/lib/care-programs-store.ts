// Programmes de soins de l'établissement : programmes fournis, éventuellement modifiés ou retirés,
// et programmes créés par les services (table care_program_defs).
import type { SupabaseClient } from "@supabase/supabase-js";
import { PROGRAMS, SERVICE_PROGRAMS, type Program } from "@/lib/care-programs";

export type ProgramEntry = Program & { services: string[]; active: boolean; origin: "fourni" | "modifie" | "cree" };

const BUILTIN_SERVICES: Record<string, string[]> = {};
for (const [code, keys] of Object.entries(SERVICE_PROGRAMS)) for (const k of keys) (BUILTIN_SERVICES[k] ??= []).push(code);

export async function loadPrograms(supabase: SupabaseClient) {
  const { data } = await supabase.from("care_program_defs").select("key, kind, title, definition, services, active, builtin");
  const all: Record<string, ProgramEntry> = {};
  for (const p of Object.values(PROGRAMS)) all[p.key] = { ...p, services: BUILTIN_SERVICES[p.key] ?? [], active: true, origin: "fourni" };
  for (const r of data ?? []) {
    const def = r.definition as Program;
    all[r.key] = { ...def, key: r.key, kind: r.kind, title: r.title, services: r.services ?? [], active: r.active, origin: PROGRAMS[r.key] ? "modifie" : "cree" } as ProgramEntry;
  }
  return {
    all,
    /** Programmes actifs affichés dans l'espace d'un service, dans l'ordre fourni puis par titre. */
    forService(code: string) {
      return Object.values(all).filter((p) => p.active && p.services.includes(code))
        .sort((a, b) => Number(a.origin === "cree") - Number(b.origin === "cree") || a.title.localeCompare(b.title, "fr"));
    },
    /** Programmes que ce service peut ajouter à son espace (ceux des autres services, ou retirés). */
    available(code: string) {
      return Object.values(all).filter((p) => !(p.active && p.services.includes(code))).sort((a, b) => a.title.localeCompare(b.title, "fr"));
    },
  };
}

export const isBuiltin = (key: string) => !!PROGRAMS[key];
