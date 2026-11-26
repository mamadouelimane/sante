import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const PAYER_STATUS: Record<string, string> = { na: "À transmettre", a_envoyer: "À transmettre", envoyee: "Transmis", rejetee: "Rejeté" };
const cell = (v: unknown) => { const s = v == null ? "" : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Relevé détaillé des créances de l'État (gratuités non remboursées), pour le rapprochement avec SEN-CSU. */
export async function GET() {
  await requireRole(["admin", "direction", "comptable", "caisse"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("invoices")
    .select("number, issued_at, payer_amount, payer_status, free_care_proof, rejection_reason, scheme:free_care_schemes(name), batch:claim_batches(number, sent_at), patient:patients(file_number, last_name, first_name, birth_date, nin)")
    .not("free_care_scheme_id", "is", null).neq("status", "annulee").neq("payer_status", "payee").gt("payer_amount", 0).order("issued_at").limit(20000);
  if (error) return new Response(error.message, { status: 500 });
  const now = Date.now();
  type I = { number: number; issued_at: string; payer_amount: number; payer_status: string; free_care_proof: string | null; rejection_reason: string | null; scheme: { name: string } | null; batch: { number: number; sent_at: string | null } | null; patient: { file_number: string; last_name: string; first_name: string; birth_date: string | null; nin: string | null } };
  const rows = [["Dispositif", "N° facture", "Date des soins", "Ancienneté (jours)", "N° dossier", "Nom", "Prénom", "Né(e) le", "NIN", "Justificatif", "Montant dû (F CFA)", "Statut", "Bordereau", "Transmis le", "Motif du rejet"]];
  for (const i of (data ?? []) as unknown as I[]) {
    rows.push([i.scheme?.name ?? "", String(i.number), i.issued_at.slice(0, 10), String(Math.floor((now - new Date(i.issued_at).getTime()) / 864e5)), i.patient.file_number, i.patient.last_name, i.patient.first_name,
      i.patient.birth_date ?? "", i.patient.nin ?? "", i.free_care_proof ?? "", String(i.payer_amount), PAYER_STATUS[i.payer_status] ?? i.payer_status,
      i.batch ? String(i.batch.number) : "", i.batch?.sent_at?.slice(0, 10) ?? "", i.rejection_reason ?? ""]);
  }
  const csv = "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="creances-etat-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
