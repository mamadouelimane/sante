import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { period } from "@/lib/accounting";
import { criteria, searchLines } from "@/lib/interrogation";

/** Export vers Excel du résultat d'une interrogation. */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "comptable", "direction"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { du, au } = period({ du: sp.du, au: sp.au });
  const { lines } = await searchLines(supabase, criteria(sp, du, au), 20000);
  const rows = [["Date", "Écriture", "Journal", "Compte", "Libellé", "Tiers", "Service", "Lettrage", "Débit", "Crédit"],
    ...lines.map((l) => [l.entry.entry_date, l.entry.number ?? "brouillard", l.entry.journal, l.account, l.label ?? l.entry.label, l.partner, l.department?.code ?? "", l.lettrage, Number(l.debit), Number(l.credit)])];
  return new NextResponse(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="interrogation-${du}-${au}.csv"` } });
}
