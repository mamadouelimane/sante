import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";
import { period, type BalanceRow } from "@/lib/accounting";

type Line = { account: string; label: string | null; partner: string | null; debit: number; credit: number; department: { code: string | null } | null;
  entry: { number: string; entry_date: string; journal: string; label: string } };

/** Exports CSV (séparateur « ; », lisible dans Excel) : journal, balance, grand livre, résultat par service. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user?.id ?? "").maybeSingle();
  if (!["admin", "comptable", "direction"].includes(me?.role ?? "")) return new NextResponse("Accès refusé", { status: 403 });
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { du, au } = period(sp);
  let rows: (string | number | null)[][] = [];
  if (kind === "balance") {
    const { data } = await supabase.rpc("account_balance", { p_from: du, p_to: au });
    rows = [["Compte", "Intitulé", "Débit", "Crédit", "Solde débiteur", "Solde créditeur"],
      ...((data ?? []) as BalanceRow[]).map((r) => [r.account, r.label, r.debit, r.credit, r.solde > 0 ? r.solde : 0, r.solde < 0 ? -r.solde : 0])];
  } else if (kind === "journal" || kind === "grand-livre") {
    let q = supabase.from("entry_lines").select("account, label, partner, debit, credit, department:departments(code), entry:journal_entries!inner(number, entry_date, journal, label, status)")
      .eq("entry.status", "validee").gte("entry.entry_date", du).lte("entry.entry_date", au).limit(50000);
    if (kind === "grand-livre") q = q.eq("account", sp.compte ?? "");
    if (kind === "journal" && sp.journal) q = q.eq("entry.journal", sp.journal);
    const { data } = await q;
    const ls = ((data ?? []) as unknown as Line[]).sort((a, b) => a.entry.entry_date.localeCompare(b.entry.entry_date) || a.entry.number.localeCompare(b.entry.number) || b.debit - a.debit);
    rows = [["Date", "Journal", "Pièce", "Compte", "Libellé de l'écriture", "Libellé de la ligne", "Tiers", "Service", "Débit", "Crédit"],
      ...ls.map((l) => [l.entry.entry_date, l.entry.journal, l.entry.number, l.account, l.entry.label, l.label, l.partner, l.department?.code ?? "", l.debit, l.credit])];
  } else if (kind === "resultat") {
    const [{ data }, { data: deps }] = await Promise.all([supabase.rpc("department_result", { p_from: du, p_to: au }), supabase.from("departments").select("id, code, name, pole")]);
    const D = new Map((deps ?? []).map((d) => [d.id, d]));
    rows = [["Code", "Service", "Pôle", "Produits", "Charges directes", "Marge"],
      ...((data ?? []) as { department_id: string | null; produits: number; charges: number }[]).map((r) => {
        const d = r.department_id ? D.get(r.department_id) : null;
        return [d?.code ?? "", d?.name ?? "Communs (non affectés)", d?.pole ?? "", r.produits, r.charges, Number(r.produits) - Number(r.charges)];
      })];
  } else return new NextResponse("Export inconnu", { status: 404 });
  return new NextResponse(toCsv(rows), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${kind}${sp.compte ? "-" + sp.compte : ""}-${du}-${au}.csv"` } });
}
