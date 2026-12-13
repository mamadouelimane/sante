import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { qrSvg } from "@/lib/qr";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName, unitFr } from "@/lib/format";

export const metadata = { title: "Ordonnance" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: rx } = await supabase.from("prescriptions")
    .select("number, created_at, notes, verification_code, patient:patients(first_name, last_name, file_number, birth_date), prescriber:profiles!prescriptions_prescriber_id_fkey(full_name, specialty, order_number), items:prescription_items(dose, route, frequency, duration_days, quantity, instructions, drug:drugs(dci, form, strength, unit))")
    .eq("id", id).maybeSingle();
  if (!rx) notFound();
  const p = rx.patient as unknown as { first_name: string; last_name: string; file_number: string; birth_date: string | null };
  const items = rx.items as unknown as { dose: string; route: string; frequency: string; duration_days: number; quantity: number; instructions: string | null; drug: { dci: string; form: string; strength: string | null; unit: string } }[];
  const h = await headers();
  const base = process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const url = `${base.replace(/\/$/, "")}/verifier/${rx.verification_code}`;
  const qr = await qrSvg(url);
  const until = new Date(new Date(rx.created_at).getTime() + 90 * 86_400_000);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-4 sm:p-10">
        <PrintHeader clinic={staff.clinic} title={`ORDONNANCE N° ${rx.number}`} />
        <div className="mb-8 flex flex-col justify-between gap-2 text-sm sm:flex-row print:flex-row">
          <div><b>{fullName(p)}</b><br />Dossier {p.file_number}{age(p.birth_date) !== null ? ` · ${age(p.birth_date)} ans` : ""}</div>
          <div className="sm:text-right print:text-right">Dakar, le {dateFr(rx.created_at)}</div>
        </div>
        <ol className="mb-10 list-decimal space-y-4 pl-6 text-[15px] leading-relaxed">
          {items.map((i, k) => (
            <li key={k}><b>{i.drug.dci} {i.drug.strength ?? ""}</b> ({i.drug.form}) — {i.quantity} {unitFr(i.drug.unit, i.quantity)}<br />
              <span className="text-sm">{i.dose}, voie {i.route}, {i.frequency}, pendant {i.duration_days} jour(s){i.instructions ? `. ${i.instructions}` : ""}</span></li>
          ))}
        </ol>
        {rx.notes && <p className="mb-10 text-sm">{rx.notes}</p>}
        <div className="flex flex-col items-start justify-between gap-6 text-sm sm:flex-row sm:items-end print:flex-row print:items-end">
          <div className="flex min-w-0 items-center gap-3" data-qr>
            <div className="h-24 w-24 shrink-0" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="min-w-0 wrap-anywhere text-xs leading-snug text-muted">
              Ordonnance vérifiable<br />Code <b className="font-mono text-ink" data-code>{rx.verification_code}</b><br />
              {url.replace(/^https?:\/\//, "").replace(/\/[^/]+$/, "/…")}<br />Valable jusqu&apos;au {dateFr(until.toISOString())}
            </div>
          </div>
          <div className="sm:text-right print:text-right">
          <div className="font-semibold">{(rx.prescriber as unknown as { full_name: string } | null)?.full_name ?? ""}</div>
          {(rx.prescriber as unknown as { specialty: string | null; order_number: string | null } | null)?.specialty && <div className="text-xs">{(rx.prescriber as unknown as { specialty: string }).specialty}</div>}
          {(rx.prescriber as unknown as { order_number: string | null } | null)?.order_number && <div className="text-xs" data-ordre>N° d&apos;Ordre {(rx.prescriber as unknown as { order_number: string }).order_number}</div>}
          <div className="mt-5 text-muted sm:mt-16 print:mt-16">Signature et cachet</div>
          </div>
        </div>
      </article>
    </div>
  );
}
