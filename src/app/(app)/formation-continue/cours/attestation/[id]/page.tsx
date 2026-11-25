import { notFound } from "next/navigation";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "Attestation de formation" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const me = await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase.from("course_attempts").select("certificate_code, created_at, score, passed, person:profiles!course_attempts_profile_id_fkey(full_name), course:training_courses(title, hours, validity_months)").eq("id", id).maybeSingle();
  if (!a?.passed || !a.certificate_code) notFound();
  const { data: cl } = await supabase.from("clinics").select("name").eq("id", me.clinic_id).maybeSingle();
  const c = a.course as unknown as { title: string; hours: number; validity_months: number | null };
  const done = String(a.created_at).slice(0, 10);
  const until = c.validity_months ? new Date(new Date(done).setMonth(new Date(done).getMonth() + c.validity_months)).toISOString().slice(0, 10) : null;
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? "https://gravity-sante.vercel.app"}/verifier/${a.certificate_code}`;
  return (
    <div className="mx-auto max-w-2xl" data-attestation>
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <div className="rounded-xl border-2 border-ink bg-white p-10 text-center">
        <p className="text-sm text-muted">{cl?.name}</p>
        <h1 className="mt-6 text-2xl font-bold">Attestation de formation</h1>
        <p className="mt-8">Nous attestons que</p>
        <p className="mt-2 text-xl font-bold">{(a.person as unknown as { full_name: string }).full_name}</p>
        <p className="mt-4">a suivi et validé en ligne la formation</p>
        <p className="mt-2 text-lg font-semibold">{c.title}</p>
        <p className="mt-2 text-sm text-muted">{c.hours} heures, validée le {dateFr(done)}{a.score !== null ? ` avec un score de ${a.score} %` : ""}</p>
        {until && <p className="mt-2 text-sm">Valable jusqu&apos;au {dateFr(until)}</p>}
        <div className="mt-8 flex items-center justify-center gap-4">
          <div className="h-24 w-24" dangerouslySetInnerHTML={{ __html: await qrSvg(url) }} />
          <p className="text-left text-xs text-muted">Vérification : {url}<br />Code {a.certificate_code}</p>
        </div>
      </div>
    </div>
  );
}
