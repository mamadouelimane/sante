import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, fullName } from "@/lib/format";
import { ANESTHESIA, CHECKLIST } from "@/lib/checklist";

export const metadata = { title: "Compte rendu opératoire" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const { id } = await params;
  const supabase = await createClient();
  const { data: s } = await supabase.from("surgeries").select("*, theatre:theatres(name), patient:patients(first_name, last_name, file_number, birth_date, sex), surgeon:profiles!surgeries_surgeon_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!s) notFound();
  const p = s.patient as { first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null };
  const cl = (s.checklist ?? {}) as Record<string, { done?: boolean; by?: string; at?: string }>;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10 text-sm">
        <PrintHeader clinic={staff.clinic} title={`COMPTE RENDU OPÉRATOIRE N° ${s.number}`} />
        <p className="mb-4"><b>{fullName(p)}</b> · {p.file_number}{age(p.birth_date) !== null ? ` · ${age(p.birth_date)} ans` : ""} · {p.sex ?? ""}</p>
        <table className="mb-6 w-full"><tbody>
          {[["Intervention", s.procedure], ["Salle", (s.theatre as { name: string }).name], ["Début / fin", `${dateTimeFr(s.started_at)} — ${dateTimeFr(s.ended_at)}`],
            ["Chirurgien", (s.surgeon as { full_name: string } | null)?.full_name ?? "—"], ["Anesthésiste", s.anesthetist ?? "—"],
            ["Anesthésie", s.anesthesia ? ANESTHESIA[s.anesthesia] : "—"], ["ASA", s.asa ?? "—"]].map(([k, v]) => (
            <tr key={String(k)} className="border-b border-line"><td className="w-40 py-1 text-muted">{k}</td><td className="py-1">{String(v)}</td></tr>))}
        </tbody></table>
        <h2 className="mb-2 font-bold">Compte rendu</h2>
        <p className="mb-4 whitespace-pre-wrap leading-relaxed">{s.report}</p>
        <p className="mb-6"><b>Complications :</b> {s.complications || "aucune"}</p>
        <h2 className="mb-2 font-bold">Check-list de sécurité chirurgicale (OMS)</h2>
        <ul className="mb-10">{(["sign_in", "time_out", "sign_out"] as const).map((k) => <li key={k}>{CHECKLIST[k].label} : {cl[k]?.done ? `validé par ${cl[k].by}, ${dateTimeFr(cl[k].at!)}` : "non validé"}</li>)}</ul>
        <div className="text-right"><div className="font-semibold">{(s.surgeon as { full_name: string } | null)?.full_name ?? ""}</div><div className="mt-16 text-muted">Signature</div></div>
      </article>
    </div>
  );
}
