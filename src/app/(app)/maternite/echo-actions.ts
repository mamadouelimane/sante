"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").replace(",", ".").trim(); return s === "" ? null : Number(s); };
const go = (id: string, error: { message: string } | null, ok: string): never => {
  const path = `/maternite/${id}/echographies`;
  if (error) redirect(`${path}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(path);
  redirect(`${path}?ok=${ok}`);
};

export async function addObstetricScan(pregnancyId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "imagerie"]);
  const supabase = await createClient();
  const ca = String(f.get("cardiac_activity") ?? "");
  const { error } = await supabase.from("obstetric_scans").insert({
    pregnancy_id: pregnancyId, kind: String(f.get("kind") ?? ""), fetuses: num(f.get("fetuses")) ?? 1,
    scanned_at: str(f.get("scanned_at")) ? new Date(String(f.get("scanned_at"))).toISOString() : undefined,
    cardiac_activity: ca === "" ? null : ca === "1", fhr: num(f.get("fhr")), crl_mm: num(f.get("crl_mm")), bpd_mm: num(f.get("bpd_mm")), hc_mm: num(f.get("hc_mm")),
    ac_mm: num(f.get("ac_mm")), fl_mm: num(f.get("fl_mm")), presentation: str(f.get("presentation")), placenta: str(f.get("placenta")), amniotic: str(f.get("amniotic")),
    cervix_mm: num(f.get("cervix_mm")), anomalies: str(f.get("anomalies")), conclusion: str(f.get("conclusion")),
  });
  go(pregnancyId, error, "echo");
}

export async function applyScanEdd(pregnancyId: string, scanId: string) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("apply_scan_edd", { p_scan: scanId });
  go(pregnancyId, error, "terme");
}
