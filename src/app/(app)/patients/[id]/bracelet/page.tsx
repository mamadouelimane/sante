import Link from "next/link";
import { notFound } from "next/navigation";
import { Notice } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";
import { code128Svg } from "@/lib/code128";
import { logAccess } from "@/lib/refs";
import { PrintWristband } from "./print-wristband";

export const metadata = { title: "Bracelet d'identification" };

// Bracelet d'identification : nom en capitales, date de naissance, sexe, n° de dossier en code-barres
// (lu par les douchettes au lit du patient, au labo, à la pharmacie), allergies en rouge, photo facultative.
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, file_number, national_id, allergies, blood_group, deceased_at").eq("id", id).maybeSingle();
  if (!p) notFound();
  await logAccess(id, "bracelet");
  const [{ data: photo }, { data: adm }, { data: logs }] = await Promise.all([
    supabase.from("patient_attachments").select("id").eq("patient_id", id).in("category", ["photo", "piece_identite"]).in("mime", ["image/jpeg", "image/png", "image/webp"]).is("deleted_at", null).order("uploaded_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("admissions").select("number, ward:wards(name), bed:beds(number)").eq("patient_id", id).eq("status", "en_cours").maybeSingle(),
    supabase.rpc("wristband_last_print", { p_patient: id }),
  ]);
  const child = sp.taille === "enfant" || (age(p.birth_date) ?? 99) < 12;
  const withPhoto = sp.photo !== "0" && !!photo;
  const allergies = (p.allergies ?? []) as string[];
  const a = age(p.birth_date);
  const ward = adm ? `${(adm.ward as unknown as { name: string } | null)?.name ?? ""}${(adm.bed as unknown as { number: string } | null) ? ` · lit ${(adm.bed as unknown as { number: string }).number}` : ""}` : null;
  const printed = !!logs;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted">
          <p>Format {child ? "enfant (18 × 200 mm)" : "adulte (25 × 250 mm)"}. Vérifiez l&apos;identité avec le patient avant de poser le bracelet.</p>
          <p className="mt-1 flex flex-wrap gap-3">
            <Link className="text-primary" href={`?taille=${child ? "adulte" : "enfant"}${sp.photo ? `&photo=${sp.photo}` : ""}`}>Format {child ? "adulte" : "enfant"}</Link>
            {photo && <Link className="text-primary" href={`?photo=${withPhoto ? "0" : "1"}${sp.taille ? `&taille=${sp.taille}` : ""}`}>{withPhoto ? "Sans photo" : "Avec photo"}</Link>}
            {!photo && <Link className="text-primary" href={`/patients/${id}/pieces`}>Ajouter une photo d&apos;identité</Link>}
            <Link className="text-primary" href={`/patients/${id}`}>Dossier patient</Link>
          </p>
          {printed && <p className="mt-1" data-derniere-impression>Dernière impression : {new Date(logs as string).toLocaleString("fr-FR", { timeZone: "Africa/Dakar" })}</p>}
        </div>
        <PrintWristband patientId={id} printed={printed} />
      </div>
      {p.deceased_at && <Notice tone="danger">Patient décédé : pas de bracelet.</Notice>}
      {!p.deceased_at && (
        <div className="print-area">
          <div className="responsive-table overflow-x-auto print:overflow-visible" role="region" aria-label="Aperçu du bracelet" tabIndex={0}>
            <div data-bracelet className={`flex items-center gap-3 overflow-hidden rounded-full border-2 border-black bg-white px-6 text-black ${child ? "h-[18mm] w-[200mm]" : "h-[25mm] w-[250mm]"}`}>
              {withPhoto && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={`/api/pieces/${photo!.id}`} alt="" className={`shrink-0 rounded object-cover grayscale ${child ? "h-[14mm] w-[11mm]" : "h-[20mm] w-[16mm]"}`} />
              )}
              <div className="min-w-0 shrink-0 leading-tight">
                <p className={`font-bold uppercase ${child ? "text-[10px]" : "text-[13px]"}`} data-nom>{p.last_name} {p.first_name}</p>
                <p className={child ? "text-[8px]" : "text-[10px]"}>Né(e) le {p.birth_date ? dateFr(p.birth_date) : "—"}{a !== null ? ` (${a} ans)` : ""} · {p.sex === "F" ? "F" : p.sex === "M" ? "M" : "—"}{p.blood_group ? ` · ${p.blood_group}` : ""}</p>
                <p className={`font-mono ${child ? "text-[8px]" : "text-[10px]"}`}>Dossier {p.file_number}{p.national_id ? ` · ${p.national_id}` : ""}</p>
                {ward && <p className={child ? "text-[8px]" : "text-[10px]"}>{ward}</p>}
              </div>
              <div className="shrink-0 [&>svg]:h-full [&>svg]:w-full" style={{ height: child ? "11mm" : "15mm", width: child ? "40mm" : "55mm" }} dangerouslySetInnerHTML={{ __html: code128Svg(p.file_number, 40) }} data-code={p.file_number} />
              <div className={`min-w-0 flex-1 rounded px-2 py-1 font-bold leading-tight ${allergies.length ? "bg-black text-white" : ""} ${child ? "text-[8px]" : "text-[10px]"}`} data-allergies>
                {allergies.length ? <>ALLERGIES : {allergies.join(", ").toUpperCase()}</> : <span className="font-normal">Pas d&apos;allergie connue</span>}
              </div>
            </div>
          </div>
          <p className="no-print mt-3 text-xs text-muted">{fullName(p)} — le code-barres reprend le n° de dossier : une douchette le saisit directement dans les champs de recherche.</p>
        </div>
      )}
    </div>
  );
}
