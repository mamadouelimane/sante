import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { ipsBundle } from "@/lib/fhir-clinical";

/** Résumé patient international (IPS, FHIR R4) à remettre au patient ou à un autre établissement. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!["admin", "medecin", "infirmier"].includes(staff.role)) return new Response("Accès refusé", { status: 403 });
  const { id } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, phone, address, nin, national_id, file_number, updated_at, allergies").eq("id", id).maybeSingle();
  if (!p) return new Response("Dossier introuvable", { status: 404 });
  const { data: clinic } = await supabase.from("clinics").select("id, name, address, phone, facility_code").eq("id", staff.clinic_id).single();
  await logAccess(id, "resume_ips");
  const base = `${new URL(req.url).origin}/api/fhir`;
  const doc = await ipsBundle(supabase, p, clinic!, base, staff.full_name);
  return new Response(JSON.stringify(doc, null, 2), {
    headers: { "Content-Type": "application/fhir+json; charset=utf-8", "Content-Disposition": `attachment; filename="resume-patient-${p.file_number}.json"`, "Cache-Control": "no-store" },
  });
}
