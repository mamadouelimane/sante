import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { period } from "@/lib/accounting";

/** Export des écritures validées au format d'échange (réimportable). */
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "comptable", "direction"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { du, au } = period({ du: sp.du, au: sp.au });
  let q = supabase.from("entry_lines").select("account, label, debit, credit, tiers:third_parties(code), department:departments(code), entry:journal_entries!inner(number, journal, entry_date, label, status)")
    .eq("entry.status", "validee").gte("entry.entry_date", du).lte("entry.entry_date", au).limit(50000);
  if (/^[A-Z0-9]{2,4}$/.test(sp.journal ?? "")) q = q.eq("entry.journal", sp.journal);
  const { data } = await q;
  type L = { account: string; label: string | null; debit: number; credit: number; tiers: { code: string } | null; department: { code: string | null } | null; entry: { number: string; journal: string; entry_date: string; label: string } };
  const ls = ((data ?? []) as unknown as L[]).sort((a, b) => a.entry.journal.localeCompare(b.entry.journal) || a.entry.entry_date.localeCompare(b.entry.entry_date) || a.entry.number.localeCompare(b.entry.number));
  const rows = [["Journal", "Date", "Pièce", "Libellé", "Compte", "Tiers", "Débit", "Crédit", "N° d'écriture", "Service"],
    ...ls.map((l) => { const [dd, mm, yy] = [l.entry.entry_date.slice(8, 10), l.entry.entry_date.slice(5, 7), l.entry.entry_date.slice(0, 4)]; return [l.entry.journal, `${dd}/${mm}/${yy}`, l.entry.number, l.label ?? l.entry.label, l.account, l.tiers?.code ?? "", Number(l.debit) || "", Number(l.credit) || "", l.entry.number, l.department?.code ?? ""]; })];
  return new NextResponse(toCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="ecritures-${du}-${au}.csv"` } });
}
