"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const s = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").trim(); return v || null; };
const back = (vue: string, error?: { message: string } | null, ok = "1") => redirect(`/securite/conformite?vue=${vue}&${error ? `erreur=${encodeURIComponent(error.message)}` : `ok=${ok}`}`);

export async function initRegister() {
  await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).rpc("init_processing_register");
  back("traitements", error, "registre");
}
export async function saveProcessing(f: FormData) {
  await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).from("processing_activities").update({
    cdp_formality: s(f, "cdp_formality"), cdp_status: s(f, "cdp_status"), cdp_reference: s(f, "cdp_reference"), retention: s(f, "retention") ?? "",
    recipients: s(f, "recipients") ?? "", updated_at: new Date().toISOString(),
  }).eq("id", String(f.get("id")));
  back("traitements", error);
}
export async function addRequest(f: FormData) {
  await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).from("rights_requests").insert({
    requester_name: s(f, "requester_name"), requester_contact: s(f, "requester_contact"), requester_quality: s(f, "requester_quality"),
    kind: s(f, "kind"), details: s(f, "details") ?? "", identity_checked: f.get("identity_checked") === "1", patient_id: s(f, "patient_id"),
  });
  back("droits", error, "demande");
}
export async function answerRequest(f: FormData) {
  await requireRole(["admin", "direction"]);
  const status = String(f.get("status"));
  const done = ["repondue", "refusee"].includes(status);
  const { error } = await (await createClient()).from("rights_requests").update({ status, response: s(f, "response"), responded_at: done ? new Date().toISOString() : null }).eq("id", String(f.get("id")));
  back("droits", error);
}
export async function addBreach(f: FormData) {
  await requireRole(["admin", "direction"]);
  const { error } = await (await createClient()).from("data_breaches").insert({
    nature: s(f, "nature"), description: s(f, "description"), data_concerned: s(f, "data_concerned") ?? "", severity: s(f, "severity"),
    persons_count: f.get("persons_count") ? Number(f.get("persons_count")) : null, occurred_at: s(f, "occurred_at"), measures: s(f, "measures") ?? "",
    health_data: f.get("health_data") === "1",
  });
  back("violations", error, "violation");
}
export async function updateBreach(f: FormData) {
  await requireRole(["admin", "direction"]);
  const now = new Date().toISOString(), what = String(f.get("what"));
  const patch: Record<string, unknown> = what === "cdp" ? { cdp_notified_at: now } : what === "personnes" ? { persons_informed_at: now } : what === "close" ? { closed_at: now, measures: s(f, "measures") ?? "" } : { measures: s(f, "measures") ?? "", consequences: s(f, "consequences") ?? "" };
  const { error } = await (await createClient()).from("data_breaches").update(patch).eq("id", String(f.get("id")));
  back("violations", error);
}
