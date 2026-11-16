import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateTimeFr, fullName } from "@/lib/format";
import { MODALITY } from "@/lib/labels";

export const metadata = { title: "Compte rendu d'imagerie" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "imagerie", "direction"]);
  const { id } = await params;
  const supabase = await createClient();
  const { data: o } = await supabase.from("imaging_orders")
    .select("*, patient:patients(first_name, last_name, file_number, birth_date, sex), requester:profiles!imaging_orders_requested_by_fkey(full_name), validator:profiles!imaging_orders_validated_by_fkey(full_name)")
    .eq("id", id).maybeSingle();
  if (!o || o.status !== "validee") notFound();
  const p = o.patient as { first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null };
  const who = (x: unknown) => (x as { full_name: string } | null)?.full_name ?? "—";
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10 text-sm">
        <PrintHeader clinic={staff.clinic} title="COMPTE RENDU D'IMAGERIE" right={<div className="text-xs text-muted">{o.number}</div>} />
        <div className="mb-6 grid grid-cols-2 gap-4 rounded-lg bg-bg p-4">
          <div><b>{fullName(p)}</b><br />Dossier {p.file_number}<br />{p.sex === "F" ? "Femme" : p.sex === "M" ? "Homme" : ""}{age(p.birth_date) !== null ? `, ${age(p.birth_date)} ans` : ""}</div>
          <div className="text-right">Demandeur : {who(o.requester)}<br />Examen réalisé : {dateTimeFr(o.performed_at)}</div>
        </div>
        <h2 className="mb-1 text-base font-bold uppercase text-primary-strong">{o.exam_name}</h2>
        <p className="mb-4 text-muted">{MODALITY[o.modality]}{o.technique ? ` · ${o.technique}` : ""}{o.dose ? ` · dose : ${o.dose}` : ""}</p>
        <h3 className="font-semibold">Indication</h3>
        <p className="mb-4 whitespace-pre-wrap">{o.clinical_info}{o.question ? `\nQuestion : ${o.question}` : ""}</p>
        <h3 className="font-semibold">Résultats</h3>
        <p className="mb-4 whitespace-pre-wrap">{o.findings ?? "—"}</p>
        <h3 className="font-semibold">Conclusion</h3>
        <p className="mb-4 whitespace-pre-wrap font-semibold">{o.conclusion}</p>
        {o.addendum && <><h3 className="font-semibold">Addendum</h3><p className="mb-4 whitespace-pre-wrap">{o.addendum}</p></>}
        <p className="mt-10 text-right">Validé et signé électroniquement par <b>{who(o.validator)}</b><br />le {dateTimeFr(o.validated_at)}</p>
      </article>
    </div>
  );
}
