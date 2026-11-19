import Link from "next/link";
import { Badge, PageHeader, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, fullName } from "@/lib/format";
import { QUOTE_STATUS, quoteTotals } from "@/lib/quotes";

export const metadata = { title: "Devis" };

export default async function Page() {
  await requireRole(["admin", "caisse", "accueil", "direction", "medecin", "comptable"]);
  const supabase = await createClient();
  const { data } = await supabase.from("quotes").select("id, number, title, status, valid_until, discount, coverage_rate, created_at, patient:patients(first_name, last_name, file_number), items:quote_items(quantity, unit_price)").order("created_at", { ascending: false }).limit(100);
  type Q = { id: string; number: number; title: string; status: string; valid_until: string; discount: number; coverage_rate: number; created_at: string; patient: { first_name: string; last_name: string; file_number: string } | null; items: { quantity: number; unit_price: number }[] };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Devis" subtitle="Estimations remises avant les soins (chirurgie programmée, accouchement, examens), transformables en facture" />
      <Table head={["N°", "Patient", "Objet", "Montant", "Validité", "Statut"]} empty="Aucun devis. Créez-en un depuis le dossier d'un patient.">
        {((data ?? []) as unknown as Q[]).map((q) => {
          const t = quoteTotals(q.items, q.discount, q.coverage_rate);
          const expired = q.valid_until < today && !["facture", "refuse"].includes(q.status);
          return (
            <tr key={q.id}>
              <Td><Link className="font-semibold text-primary" href={`/devis/${q.id}`}>{q.number}</Link></Td>
              <Td>{fullName(q.patient)}<div className="text-xs text-muted">{q.patient?.file_number}</div></Td>
              <Td className="text-sm">{q.title}</Td>
              <Td className="tabular-nums">{fcfa(t.total)}{t.payer > 0 && <div className="text-xs text-muted">reste à charge {fcfa(t.patient)}</div>}</Td>
              <Td className={`text-sm ${expired ? "text-danger" : ""}`}>{dateFr(q.valid_until)}{expired ? " (expiré)" : ""}</Td>
              <Td><Badge tone={QUOTE_STATUS[q.status].tone}>{QUOTE_STATUS[q.status].label}</Badge></Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
