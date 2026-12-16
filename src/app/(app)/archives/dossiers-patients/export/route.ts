import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Copie complète du dossier d'un patient (JSON, format ouvert) : demande d'accès ou de copie, transfert vers un autre établissement.
// Réservée aux archives et à l'administrateur ; le motif est obligatoire et l'export est tracé dans le cycle de vie du dossier.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const motif = (url.searchParams.get("motif") ?? "").trim();
  const back = (m: string) => NextResponse.redirect(new URL(`/archives/dossiers-patients?erreur=${encodeURIComponent(m)}`, url));
  const supabase = await createClient();
  let id = url.searchParams.get("patient") ?? "";
  const file = (url.searchParams.get("dossier") ?? "").trim();
  if (!id && file) id = (await supabase.from("patients").select("id").eq("file_number", file).maybeSingle()).data?.id ?? "";
  if (!id) return back("Dossier patient introuvable : vérifiez le numéro.");
  const { data, error } = await supabase.rpc("patient_record_export", { p_patient: id, p_reason: motif });
  if (error) return back(error.message);
  await supabase.rpc("log_access", { p_patient: id, p_resource: "export_dossier_patient", p_resource_id: null });
  const number = ((data as { data?: { patient?: { file_number?: string } } })?.data?.patient?.file_number ?? "dossier").replace(/[^A-Za-z0-9-]/g, "");
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="dossier-${number}-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" },
  });
}
