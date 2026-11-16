import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";

export const metadata = { title: "Ordonnance" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: rx } = await supabase.from("prescriptions")
    .select("number, created_at, notes, patient:patients(first_name, last_name, file_number, birth_date), prescriber:profiles!prescriptions_prescriber_id_fkey(full_name), items:prescription_items(dose, route, frequency, duration_days, quantity, instructions, drug:drugs(dci, form, strength, unit))")
    .eq("id", id).maybeSingle();
  if (!rx) notFound();
  const p = rx.patient as unknown as { first_name: string; last_name: string; file_number: string; birth_date: string | null };
  const items = rx.items as unknown as { dose: string; route: string; frequency: string; duration_days: number; quantity: number; instructions: string | null; drug: { dci: string; form: string; strength: string | null; unit: string } }[];
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10">
        <PrintHeader clinic={staff.clinic} title={`ORDONNANCE N° ${rx.number}`} />
        <div className="mb-8 flex justify-between text-sm">
          <div><b>{fullName(p)}</b><br />Dossier {p.file_number}{age(p.birth_date) !== null ? ` · ${age(p.birth_date)} ans` : ""}</div>
          <div className="text-right">Dakar, le {dateFr(rx.created_at)}</div>
        </div>
        <ol className="mb-10 list-decimal space-y-4 pl-6 text-[15px] leading-relaxed">
          {items.map((i, k) => (
            <li key={k}><b>{i.drug.dci} {i.drug.strength ?? ""}</b> ({i.drug.form}) — {i.quantity} {i.drug.unit}<br />
              <span className="text-sm">{i.dose}, voie {i.route}, {i.frequency}, pendant {i.duration_days} jour(s){i.instructions ? `. ${i.instructions}` : ""}</span></li>
          ))}
        </ol>
        {rx.notes && <p className="mb-10 text-sm">{rx.notes}</p>}
        <div className="text-right text-sm">
          <div className="font-semibold">{(rx.prescriber as unknown as { full_name: string } | null)?.full_name ?? ""}</div>
          <div className="mt-16 text-muted">Signature et cachet</div>
        </div>
      </article>
    </div>
  );
}
