import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getStaff, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { code128Svg } from "@/lib/code128";
import { logAccess } from "@/lib/refs";

export const metadata = { title: "Carte patient" };

/** Carte patient au format carte de crédit (85,6 × 54 mm) : identité, n° de dossier en code-barres, groupe, allergies. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "accueil", "medecin", "infirmier", "caisse"]);
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, file_number, blood_group, allergies").eq("id", id).maybeSingle();
  if (!p) notFound();
  await logAccess(id, "carte_patient");
  const h = await headers();
  const host = h.get("host") ?? "";
  const allergies = (p.allergies ?? []) as string[];
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">Format carte (85,6 × 54 mm), à imprimer sur carton ou à plastifier. <Link className="text-primary underline" href={`/patients/${id}`}>Retour au dossier</Link></p>
        <PrintButton />
      </div>
      <div className="responsive-table overflow-x-auto print:overflow-visible" role="region" aria-label="Aperçu de la carte patient" tabIndex={0}>
        <article className="print-area mx-auto flex h-[54mm] w-[85.6mm] flex-col justify-between overflow-hidden rounded-xl border-2 border-primary bg-white p-[3mm] text-black" data-carte-patient>
          <div className="flex items-start justify-between">
            <div className="text-[7pt] font-semibold uppercase leading-tight text-primary">{staff.clinic.name}<br /><span className="font-normal normal-case text-black">{staff.clinic.phone ?? ""}</span></div>
            <div className="text-right text-[7pt] leading-tight">Carte patient</div>
          </div>
          <div>
            <p className="text-[11pt] font-bold uppercase leading-tight">{p.last_name}</p>
            <p className="text-[10pt] leading-tight">{p.first_name}</p>
            <p className="text-[7pt]">{p.sex === "F" ? "Née" : "Né"} le {p.birth_date ? dateFr(p.birth_date) : "—"}{p.blood_group ? <> · groupe <b>{p.blood_group}</b></> : null}</p>
            {allergies.length > 0 && <p className="text-[7pt] font-bold text-red-700">Allergies : {allergies.join(", ")}</p>}
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="w-[45mm]"><div dangerouslySetInnerHTML={{ __html: code128Svg(p.file_number, 22) }} className="[&>svg]:h-[8mm] [&>svg]:w-full" /><p className="text-center font-mono text-[7pt]" data-dossier>{p.file_number}</p></div>
            <p className="text-right text-[6pt] leading-tight">Mon dossier en ligne :<br />{host}/portail</p>
          </div>
        </article>
      </div>
    </div>
  );
}
