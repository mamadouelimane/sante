import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { period } from "@/lib/accounting";
import { EDITIONS, editionCsvRows, loadEdition } from "@/lib/editions";

/** Export d'une édition comptable vers Excel (CSV séparé par « ; », lisible directement par Excel en français). */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role, clinic_id").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "comptable", "direction"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const key = EDITIONS[sp.edition ?? ""] ? sp.edition : "balance";
  const { du, au } = period({ du: sp.du, au: sp.au });
  const p = { du, au, journal: sp.journal || undefined, type: sp.type || undefined, compte: /^\d{1,8}$/.test(sp.compte ?? "") ? sp.compte : undefined };
  const r = await loadEdition(supabase, key, p);
  const { data: clinic } = await supabase.from("clinics").select("name").eq("id", me!.clinic_id).maybeSingle();
  return new NextResponse(toCsv(editionCsvRows(r!, p, clinic?.name ?? "")), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${key}-${du}-${au}.csv"` },
  });
}
