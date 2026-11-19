import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { MANNER, PLACE } from "@/lib/deaths";

export const metadata = { title: "Certificat de décès" };

/** Deux volets : volet administratif (état civil, avec QR de vérification) et volet médical confidentiel (sous pli fermé). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: d } = await supabase.from("death_certificates").select("*, signer:profiles!death_certificates_certified_by_fkey(order_number), patient:patients(first_name, last_name, file_number, birth_date, sex, address)").eq("id", id).maybeSingle();
  if (!d || d.status !== "certifie") notFound();
  const p = d.patient as { first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null; address: string | null };
  const h = await headers();
  const base = process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const qr = await qrSvg(`${base.replace(/\/$/, "")}/verifier/${d.verification_code}`);
  const medical = can(staff, ["admin", "medecin"]);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10">
        <PrintHeader clinic={staff.clinic} title={`CERTIFICAT DE DÉCÈS N° ${d.number}`} />
        <p className="mb-2 text-xs uppercase tracking-wide text-muted">Volet administratif — à remettre à l&apos;officier d&apos;état civil</p>
        <p className="text-[15px] leading-relaxed">Je soussigné(e), {d.certifier_name}, docteur en médecine, certifie que <b>{fullName(p)}</b>, {p.sex === "F" ? "née" : "né"}{p.birth_date ? ` le ${dateFr(p.birth_date)}` : ""}{p.address ? `, domicilié(e) ${p.address}` : ""}, est {p.sex === "F" ? "décédée" : "décédé"} le <b>{dateTimeFr(d.died_at)}</b> ({PLACE[d.place].toLowerCase()}).</p>
        <p className="mt-3 text-[15px]">Obstacle médico-légal à l&apos;inhumation : <b>{d.medicolegal_obstacle ? "OUI" : "non"}</b>.</p>
        <div className="mt-6 flex items-end justify-between text-sm">
          <div className="flex items-center gap-3"><div className="h-24 w-24" dangerouslySetInnerHTML={{ __html: qr }} /><div className="text-xs text-muted">Vérifiable en ligne<br />code <b className="font-mono text-ink">{d.verification_code}</b></div></div>
          <div className="text-right">Fait le {dateFr(d.certified_at)}<br /><b>{d.certifier_name}</b>{(d.signer as { order_number: string | null } | null)?.order_number ? <><br />N° d&apos;Ordre {(d.signer as { order_number: string }).order_number}</> : null}<div className="mt-12 text-muted">Signature et cachet</div></div>
        </div>
        {medical && (
          <section className="mt-10 border-t-2 border-dashed border-line pt-6" style={{ breakBefore: "page" }}>
            <p className="mb-2 text-xs uppercase tracking-wide text-muted">Volet médical confidentiel — sous pli fermé, à l&apos;attention du médecin de l&apos;état civil et des statistiques sanitaires</p>
            <p className="text-sm">Défunt : {fullName(p)} · dossier {p.file_number} · certificat n° {d.number}</p>
            <table className="mt-3 w-full text-sm">
              <tbody>
                {["a", "b", "c", "d"].map((l) => (
                  <tr key={l} className="border-b border-line"><td className="w-6 py-1 font-semibold">{l})</td><td>{d[`cause_${l}`] ?? ""}</td><td className="font-mono">{d[`cause_${l}_icd`] ?? ""}</td><td className="text-muted">{d[`interval_${l}`] ?? ""}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-sm">Partie II : {d.contributing ?? "—"}</p>
            <p className="mt-1 text-sm">Cause initiale (CIM-10) : <b className="font-mono">{d.underlying_icd}</b> · circonstances : {MANNER[d.manner]} · autopsie : {d.autopsy}</p>
          </section>
        )}
      </article>
    </div>
  );
}
