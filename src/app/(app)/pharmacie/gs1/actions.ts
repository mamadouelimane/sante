"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { parseGs1 } from "@/lib/gs1";

const P = "/pharmacie/gs1";
const enc = encodeURIComponent;

export async function scanBox(f: FormData) {
  await requireRole(["admin", "pharmacie", "qualite"]);
  const action = String(f.get("action") ?? "verification");
  const code = parseGs1(String(f.get("code") ?? ""));
  const supabase = await createClient();
  let patient: string | null = null;
  const file = str(f.get("file"));
  if (action === "delivrance" && file) {
    const { data } = await supabase.from("patients").select("id").eq("file_number", file.toUpperCase()).maybeSingle();
    if (!data) redirect(`${P}?mode=${action}&erreur=${enc(`Patient ${file} introuvable.`)}`);
    patient = data.id;
  }
  const { data, error } = await supabase.rpc("gs1_scan", { p_action: action, p_gtin: code.gtin, p_serial: code.serial, p_lot: code.lot, p_expiry: code.expiry, p_patient: patient });
  if (error) redirect(`${P}?mode=${action}&erreur=${enc(error.message)}`);
  revalidatePath(P);
  const r = { ...(data as Record<string, unknown>), parse: code.errors };
  redirect(`${P}?mode=${action}${file ? `&dossier=${enc(file)}` : ""}&r=${enc(Buffer.from(JSON.stringify(r)).toString("base64url"))}`);
}

export async function addRecall(f: FormData) {
  await requireRole(["admin", "pharmacie", "qualite"]);
  const supabase = await createClient();
  const raw = String(f.get("gtin") ?? "").trim();
  const gtin = raw.length > 14 ? parseGs1(raw).gtin ?? raw : raw.padStart(14, "0");
  const { data, error } = await supabase.rpc("add_recall", { p_gtin: gtin, p_lot: String(f.get("lot") ?? ""), p_reason: String(f.get("reason") ?? ""), p_source: str(f.get("source")) });
  revalidatePath(P);
  const d = data as { retirees: number; patients: number } | null;
  redirect(`${P}?vue=rappels&${error ? "erreur=" + enc(error.message.includes("check") ? "Lot et motif obligatoires." : error.message) : `ok=rappel&retirees=${d?.retirees ?? 0}&patients=${d?.patients ?? 0}`}`);
}

export async function setGtin(drug: string, f: FormData) {
  await requireRole(["admin", "pharmacie"]);
  const raw = String(f.get("gtin") ?? "").trim();
  const gtin = !raw ? null : raw.length > 14 ? parseGs1(raw).gtin : raw.padStart(14, "0");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_drug_gtin", { p_drug: drug, p_gtin: gtin });
  revalidatePath(P);
  redirect(`${P}?vue=gtin&${error ? "erreur=" + enc(error.message) : "ok=gtin"}`);
}
