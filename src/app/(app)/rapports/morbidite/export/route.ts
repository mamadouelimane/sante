import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { period } from "@/lib/reports";
import { morbidity, morbidityCsv } from "@/lib/morbidity";

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Non connecté", { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (!["admin", "direction", "medecin"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const p = period(sp);
  const { rows } = await morbidity(supabase, p, { onlyNotifiable: sp.mdo === "1" });
  return new NextResponse(morbidityCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${sp.mdo === "1" ? "mdo" : "morbidite"}-cim10-${p.du}-${p.au}.csv"` },
  });
}
