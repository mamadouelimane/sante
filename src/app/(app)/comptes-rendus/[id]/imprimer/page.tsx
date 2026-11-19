import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { PrintButton } from "@/components/print-button";
import { PrintHeader } from "@/components/print-header";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fullName } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { REPORT_KIND } from "@/lib/clinical-reports";

export const metadata = { title: "Compte rendu" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: r } = await supabase.from("clinical_reports").select("number, kind, title, body, status, signer_name, signed_at, signature_hash, verification_code, created_at, signer:profiles!clinical_reports_signed_by_fkey(order_number), patient:patients(first_name, last_name, file_number, birth_date)").eq("id", id).maybeSingle();
  if (!r || r.status !== "signe") notFound();
  const p = r.patient as unknown as { first_name: string; last_name: string; file_number: string; birth_date: string | null };
  const h = await headers();
  const base = process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const url = `${base.replace(/\/$/, "")}/verifier/${r.verification_code}`;
  const qr = await qrSvg(url);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="print-area rounded-xl border border-line bg-white p-10">
        <PrintHeader clinic={staff.clinic} title={`${REPORT_KIND[r.kind].toUpperCase()} N° ${r.number}`} />
        <div className="mb-6 flex justify-between text-sm">
          <div><b>{fullName(p)}</b><br />Dossier {p.file_number}{age(p.birth_date) !== null ? ` · ${age(p.birth_date)} ans` : ""}</div>
          <div className="text-right">Dakar, le {dateFr(r.signed_at ?? r.created_at)}</div>
        </div>
        <h2 className="mb-4 font-semibold">{r.title}</h2>
        <pre className="mb-10 whitespace-pre-wrap font-sans text-[15px] leading-relaxed">{r.body}</pre>
        <div className="flex items-end justify-between gap-6 text-sm">
          <div className="flex items-center gap-3">
            <div className="h-24 w-24" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="text-xs leading-snug text-muted">Signé électroniquement<br />par {r.signer_name}<br />le {dateTimeFr(r.signed_at!)}{(r.signer as unknown as { order_number: string | null } | null)?.order_number ? <><br />N° d&apos;Ordre {(r.signer as unknown as { order_number: string }).order_number}</> : null}<br />Code <b className="font-mono text-ink">{r.verification_code}</b></div>
          </div>
          <div className="max-w-[16rem] break-all text-right text-[10px] text-muted">Empreinte SHA-256<br /><span className="font-mono">{r.signature_hash}</span></div>
        </div>
      </article>
    </div>
  );
}
