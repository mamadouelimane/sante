import { createClient } from "./supabase/server";

/** Inscrit un essai de connexion au journal de l'établissement (sans aucun secret ni donnée de patient). */
export async function traceCall(connector: string, operation: string, ok: boolean, ms: number, detail: string) {
  const supabase = await createClient();
  await supabase.from("connector_calls").insert({ connector, operation, ok, ms, detail: detail.replace(/(Bearer|Basic|ApiToken)\s+\S+/gi, "$1 ***").slice(0, 300) });
}
