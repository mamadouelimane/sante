import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";
import { CLINICAL } from "@/lib/types";
import { PrintHeader } from "@/components/print-header";

export const metadata = { title: "Ordonnance" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(CLINICAL);
  const { id } = await params;
  const supabase = await createClient();
  const { data: v } = await supabase.from("opd_visits")
    .select("visit_date, patient:patients(first_name, last_name, file_number, birth_date, sex), doctor:profiles(full_name), notes:opd_notes(prescription, diagnosis)")
    .eq("id", id).maybeSingle();
  if (!v) notFound();
  const p = v.patient as unknown as { first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null };
  const notes = v.notes as unknown as { prescription: string | null } | null;
  const doctor = v.doctor as unknown as { full_name: string } | null;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10">
        <PrintHeader clinic={staff.clinic} title="ORDONNANCE" />
        <div className="mb-8 flex justify-between text-sm">
          <div><b>{fullName(p)}</b><br />Dossier {p.file_number}{age(p.birth_date) !== null ? ` · ${age(p.birth_date)} ans` : ""}</div>
          <div className="text-right">Dakar, le {dateFr(v.visit_date)}</div>
        </div>
        <ol className="mb-16 list-decimal space-y-3 pl-6 text-[15px] leading-relaxed">
          {(notes?.prescription ?? "").split("\n").filter((l) => l.trim()).map((l, i) => <li key={i}>{l}</li>)}
        </ol>
        <div className="text-right text-sm">
          <div className="font-semibold">{doctor?.full_name ?? ""}</div>
          <div className="mt-16 text-muted">Signature et cachet</div>
        </div>
      </article>
    </div>
  );
}
