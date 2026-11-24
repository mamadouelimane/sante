import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Fichier de commande au format du catalogue national : code;dci;quantite;prix_cession;montant (séparateur « ; », UTF-8 avec BOM pour Excel).
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: o } = await supabase.from("purchase_orders").select("number, order_date, clinic:clinics(name, facility_code), items:purchase_order_items(label, quantity, unit_price)").eq("id", id).maybeSingle();
  if (!o) return new NextResponse("Commande introuvable", { status: 404 });
  const c = o.clinic as unknown as { name: string; facility_code: string | null };
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["etablissement", "code_etablissement", "commande", "date", "code", "designation", "quantite", "prix_cession", "montant"].join(";")];
  for (const it of (o.items ?? []) as { label: string; quantity: number; unit_price: number }[]) {
    const [code, ...rest] = it.label.split(" · ");
    lines.push([q(c.name), q(c.facility_code), q(o.number), o.order_date, q(code), q(rest.join(" · ")), it.quantity, it.unit_price, it.quantity * it.unit_price].join(";"));
  }
  return new NextResponse("﻿" + lines.join("\r\n") + "\r\n", { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="commande-pna-${o.number}.csv"` } });
}
