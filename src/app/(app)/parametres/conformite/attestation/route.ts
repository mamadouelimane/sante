import { createHash } from "node:crypto";
import { getStaff } from "@/lib/session";
import { createServiceClient } from "@/lib/supabase/server";
import { complianceChecks, score } from "@/lib/compliance";

/** Attestation d'auto-évaluation, datée, avec empreinte SHA-256 de son contenu (pièce pour un dossier de certification). */
export async function GET() {
  const staff = await getStaff();
  if (!["admin", "direction"].includes(staff.role)) return new Response("Accès refusé", { status: 403 });
  const db = createServiceClient();
  const { data: clinic } = await db.from("clinics").select("name, facility_code, region").eq("id", staff.clinic_id).single();
  const checks = await complianceChecks(db, staff.clinic_id);
  const body = { logiciel: "Gravity Santé", etablissement: clinic, generee_le: new Date().toISOString(), par: staff.full_name, score: score(checks), exigences: checks.map(({ fix: _f, ...c }) => c) };
  const json = JSON.stringify(body, null, 2);
  const sha = createHash("sha256").update(json).digest("hex");
  return new Response(JSON.stringify({ ...body, empreinte_sha256: sha }, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="conformite-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" },
  });
}
