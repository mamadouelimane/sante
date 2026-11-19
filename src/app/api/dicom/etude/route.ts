import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { clinicForPacsKey } from "@/lib/pacs";

// Notification du PACS à la réception d'une étude (script Orthanc « OnStableStudy » ou équivalent) :
// { AccessionNumber, StudyInstanceUID, NumberOfSeries?, NumberOfInstances? } — balises DICOM acceptées aussi.
export async function POST(req: NextRequest) {
  const clinic = await clinicForPacsKey(req.headers.get("x-pacs-key"));
  if (!clinic) return NextResponse.json({ error: "Clé PACS invalide ou connecteur désactivé" }, { status: 401 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "Corps JSON attendu" }, { status: 400 });
  const tag = (k: string, t: string) => b[k] ?? (b[t] as { Value?: unknown[] } | undefined)?.Value?.[0];
  const { data, error } = await createServiceClient().rpc("link_study", {
    p_clinic: clinic, p_accession: String(tag("AccessionNumber", "00080050") ?? ""), p_study: String(tag("StudyInstanceUID", "0020000D") ?? ""),
    p_series: Number(tag("NumberOfSeries", "00201206") ?? 0) || null, p_instances: Number(tag("NumberOfInstances", "00201208") ?? 0) || null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const r = data as { status: string };
  return NextResponse.json(r, { status: r.status === "ok" ? 200 : r.status === "inconnu" ? 404 : 400 });
}
