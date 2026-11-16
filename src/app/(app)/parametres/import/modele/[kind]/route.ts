import { NextResponse } from "next/server";
import { toCsv } from "@/lib/csv";
import { KINDS, type Kind } from "@/lib/importers";

export async function GET(_: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const k = KINDS[kind as Kind];
  if (!k) return new NextResponse("Modèle inconnu", { status: 404 });
  return new NextResponse(toCsv([k.columns.map(([c]) => c), k.example]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="modele-${kind}.csv"` },
  });
}
