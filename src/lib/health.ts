import { createClient as createPlain } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/env";

export type Check = { name: string; ok: boolean; ms: number | null; detail?: string };

const timed = async (fn: () => Promise<boolean>, timeout = 5000): Promise<{ ok: boolean; ms: number }> => {
  const t0 = Date.now();
  try {
    const ok = await Promise.race([fn(), new Promise<boolean>((r) => setTimeout(() => r(false), timeout))]);
    return { ok, ms: Date.now() - t0 };
  } catch {
    return { ok: false, ms: Date.now() - t0 };
  }
};

/** Sondes de disponibilité : base de données (lecture réelle) et service d'authentification. Enregistre la mesure. */
export async function runChecks(source: "sonde" | "page" | "cron" = "sonde") {
  const db = createPlain(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const [base, auth] = await Promise.all([
    timed(async () => !(await db.from("platform_incidents").select("id").limit(1)).error),
    timed(async () => (await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_ANON_KEY }, cache: "no-store" })).ok),
  ]);
  const checks: Check[] = [
    { name: "Application web", ok: true, ms: null },
    { name: "Base de données", ok: base.ok, ms: base.ms },
    { name: "Connexion du personnel", ok: auth.ok, ms: auth.ms },
  ];
  const ok = base.ok && auth.ok;
  if (base.ok) await db.rpc("record_health", { p_ok: ok, p_ms: base.ms, p_source: source });
  const status = !base.ok ? "panne" : !auth.ok || base.ms > 3000 ? "degrade" : "ok";
  return { status, checks, db_ms: base.ms, at: new Date().toISOString(), version: (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7) } as const;
}
