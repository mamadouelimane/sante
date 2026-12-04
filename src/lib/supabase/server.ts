import { createServerClient } from "@supabase/ssr";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY, SUPABASE_URL } from "@/lib/env";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // appelé depuis un Server Component : le proxy (src/proxy.ts) rafraîchit la session
        }
      },
    },
  });
}

/** Client « service » : uniquement côté serveur, uniquement après avoir vérifié que l'appelant est admin. */
export function createServiceClient() {
  if (!SUPABASE_SERVICE_KEY) throw new Error("Clé SUPABASE_SERVICE_ROLE_KEY manquante (variables d'environnement Vercel ou .env.local).");
  return createAdminClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
