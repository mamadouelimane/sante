import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, days, fullName } from "@/lib/format";
import { ADM_STATUS } from "@/lib/labels";
import { WARD_ROLES } from "@/lib/types";

export const metadata = { title: "Bulletin de sortie" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole([...WARD_ROLES, "direction"]);
  const { id } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase.from("admissions")
    .select("number, admitted_at, discharged_at, status, reason, diagnosis, discharge_summary, patient:patients(first_name, last_name, file_number, birth_date, sex), ward:wards(name), bed:beds(number), doctor:profiles!admissions_doctor_id_fkey(full_name)")
    .eq("id", id).maybeSingle();
  if (!a) notFound();
  const p = a.patient as unknown as { first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null };
  const ward = a.ward as unknown as { name: string };
  const bed = a.bed as unknown as { number: string } | null;
  const doctor = a.doctor as unknown as { full_name: string } | null;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10 text-sm">
        <PrintHeader clinic={staff.clinic} title="BULLETIN DE SORTIE" />
        <div className="mb-6 grid grid-cols-2 gap-2">
          <div><b>{fullName(p)}</b><br />Dossier {p.file_number}{age(p.birth_date) !== null ? ` · ${age(p.birth_date)} ans` : ""} · {p.sex === "F" ? "F" : p.sex === "M" ? "M" : ""}</div>
          <div className="text-right">Séjour n° {a.number}<br />{ward.name}{bed ? ` · lit ${bed.number}` : ""}</div>
        </div>
        <table className="mb-6 w-full border-collapse">
          <tbody>
            {[
              ["Entrée", dateTimeFr(a.admitted_at)],
              ["Sortie", dateTimeFr(a.discharged_at)],
              ["Durée", `${days(a.admitted_at, a.discharged_at)} jour(s)`],
              ["Mode de sortie", ADM_STATUS[a.status]?.label ?? a.status],
              ["Motif d'hospitalisation", a.reason ?? "—"],
              ["Diagnostic", a.diagnosis ?? "—"],
            ].map(([k, v]) => <tr key={k} className="border-b border-line"><td className="w-48 py-2 text-muted">{k}</td><td className="py-2 font-medium">{v}</td></tr>)}
          </tbody>
        </table>
        <h2 className="mb-2 font-bold">Compte rendu de sortie</h2>
        <p className="mb-16 whitespace-pre-wrap leading-relaxed">{a.discharge_summary ?? "—"}</p>
        <div className="text-right">
          <div className="font-semibold">{doctor?.full_name ?? ""}</div>
          <div className="mt-16 text-muted">Signature et cachet</div>
        </div>
      </article>
    </div>
  );
}
