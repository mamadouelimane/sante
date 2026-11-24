"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { apiCoverage, apiSearch, getConnector, type ConnectorKind } from "@/lib/national";

const KINDS: ConnectorKind[] = ["csu", "registre_patients", "sencsu", "dhis2"];
const err = (m: string): never => redirect(`/parametres/connecteurs?erreur=${encodeURIComponent(m)}`);

export async function saveConnector(kind: ConnectorKind, f: FormData) {
  await requireRole(["admin"]);
  if (!KINDS.includes(kind)) err("Connecteur inconnu.");
  const mode = String(f.get("mode") ?? "");
  if (!["desactive", "simulation", "api"].includes(mode)) err("Mode inconnu.");
  const endpoint = str(f.get("endpoint"));
  if (endpoint && !/^https:\/\/[^\s]+$/.test(endpoint)) err("L'adresse du service doit commencer par https://");
  const timeout = Math.round(Number(f.get("timeout_s") ?? 8) * 1000);
  if (!Number.isFinite(timeout) || timeout < 1000 || timeout > 30000) err("Délai d'attente entre 1 et 30 secondes.");
  const supabase = await createClient();
  const { error } = await supabase.from("national_connectors").upsert(
    { kind, mode, endpoint, timeout_ms: timeout, last_test_at: null, last_test_ok: null, last_test_detail: null },
    { onConflict: "clinic_id,kind" });
  if (error) err(error.message);
  revalidatePath("/parametres/connecteurs");
  redirect("/parametres/connecteurs?ok=1");
}

/** Appel de contrôle avec une identité fictive : vérifie l'adresse, le jeton et le format de réponse. */
export async function testConnector(kind: ConnectorKind) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const c = await getConnector(supabase, kind);
  if (c.mode !== "api") err("Le test ne concerne que le mode API.");
  let ok = false; let detail = "";
  if (kind === "csu") {
    const a = await apiCoverage(c, { nin: null, member_number: "TEST-GRAVITY-0001", payer_name: "test", payer_rate: 0, last_name: "TEST", first_name: "GRAVITY" });
    ok = a.result !== "erreur"; detail = ok ? `Service joignable (${a.ms} ms, réponse « ${a.result} »)` : a.error ?? "erreur";
  } else if (kind === "dhis2") {
    const t0 = Date.now(); const tok = process.env.GRAVITY_DHIS2_TOKEN ?? "";
    try {
      const r = await fetch(`${(c.endpoint ?? "").replace(/\/$/, "")}/api/system/info`, { signal: AbortSignal.timeout(c.timeout_ms),
        headers: { Authorization: tok.startsWith("d2pat_") ? `ApiToken ${tok}` : tok.includes(":") ? `Basic ${Buffer.from(tok).toString("base64")}` : `Bearer ${tok}` } });
      ok = r.ok; detail = ok ? `Instance DHIS2 joignable (${Date.now() - t0} ms)` : `HTTP ${r.status}`;
    } catch (e) { detail = e instanceof Error ? e.message : "erreur"; }
  } else if (kind === "sencsu") {
    const t0 = Date.now();
    try {
      const r = await fetch(`${(c.endpoint ?? "").replace(/\/$/, "")}/metadata`, { signal: AbortSignal.timeout(c.timeout_ms), headers: { Authorization: `Bearer ${process.env.GRAVITY_SENCSU_TOKEN ?? ""}` } });
      ok = r.status < 500; detail = ok ? `Service joignable (${Date.now() - t0} ms, HTTP ${r.status})` : `HTTP ${r.status}`;
    } catch (e) { detail = e instanceof Error ? e.message : "erreur"; }
  } else {
    const a = await apiSearch(c, { id: "test", first_name: "GRAVITY", last_name: "TEST", sex: null, birth_date: "1900-01-01", phone: null, address: null, nin: null, file_number: "TEST", updated_at: new Date().toISOString() });
    ok = a.status !== "erreur"; detail = ok ? `Service joignable (${a.ms} ms)` : a.error ?? "erreur";
  }
  await supabase.from("national_connectors").update({ last_test_at: new Date().toISOString(), last_test_ok: ok, last_test_detail: detail.slice(0, 300) }).eq("kind", kind);
  redirect(`/parametres/connecteurs?test=${ok ? "ok" : "ko"}`);
}
