import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { clinicForPacsKey } from "@/lib/pacs";

// Liste de travail DICOM (modèle JSON DICOM, PS3.18) pour les appareils et le PACS : examens demandés
// ou planifiés des 7 derniers jours. Filtre facultatif : ?modality=CT
export async function GET(req: NextRequest) {
  const clinic = await clinicForPacsKey(req.headers.get("x-pacs-key"));
  if (!clinic) return NextResponse.json({ error: "Clé PACS invalide ou connecteur désactivé" }, { status: 401 });
  const modality = req.nextUrl.searchParams.get("modality");
  if (modality && !/^[A-Z]{2}$/i.test(modality)) return NextResponse.json({ error: "Modalité invalide" }, { status: 400 });
  const { data, error } = await createServiceClient().rpc("dicom_worklist", { p_clinic: clinic, p_modality: modality });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return new NextResponse(JSON.stringify(data), { headers: { "content-type": "application/dicom+json" } });
}
