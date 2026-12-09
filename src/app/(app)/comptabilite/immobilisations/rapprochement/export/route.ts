import type { NextRequest } from "next/server";
import { toCsv } from "@/lib/csv";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTING_VIEW } from "@/lib/types";

type Balance = {
  account: string;
  label: string | null;
  register_balance: number;
  ledger_balance: number;
  variance: number;
};

function spreadsheetText(value: string | null) {
  const text = (value ?? "").replace(/\r\n?/g, "\n");
  return /^[\t\n]|^\s*[=+@-]/.test(text) ? "'" + text : text;
}

export async function GET(request: NextRequest) {
  await requireRole(ACCOUNTING_VIEW);
  const id = request.nextUrl.searchParams.get("arrete");
  if (!id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    return new Response("Référence d’arrêté invalide.", { status: 400 });
  }

  const db = await createClient();
  const { data: snapshot, error } = await db.from("asset_reconciliation_snapshots")
    .select("id, balance_date, recorded_at, recorded_by, note, balances")
    .eq("id", id)
    .maybeSingle();

  if (error) return new Response("Export indisponible.", { status: 500 });
  if (!snapshot) return new Response("Arrêté introuvable.", { status: 404 });

  const balances = snapshot.balances as Balance[];
  const csv = toCsv([
    ["Arrêté", snapshot.id],
    ["Date des soldes", snapshot.balance_date],
    ["Horodatage", snapshot.recorded_at],
    ["Identifiant de l’auteur", snapshot.recorded_by],
    ["Note de contrôle", spreadsheetText(snapshot.note)],
    [],
    ["Compte", "Intitulé", "Registre (FCFA)", "Grand livre (FCFA)", "Écart (FCFA)"],
    ...balances.map((row) => [
      spreadsheetText(row.account), spreadsheetText(row.label),
      row.register_balance, row.ledger_balance, row.variance,
    ]),
  ]);

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rapprochement-${snapshot.balance_date}-${id}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
