import { notFound } from "next/navigation";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { qrSvg } from "@/lib/qr";
import { PrintButton } from "@/components/print-button";

export const metadata = { title: "Attestation de formation" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await getStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: e } = await supabase.from("training_enrollments").select("certificate_code, completed_on, person:profiles!training_enrollments_profile_id_fkey(full_name), session:training_sessions(trainer, place, course:training_courses(title, hours, validity_months)), clinic:clinics(name)").eq("id", id).maybeSingle();
  if (!e?.certificate_code) notFound();
  const s = e.session as unknown as { trainer: string | null; place: string | null; course: { title: string; hours: number; validity_months: number | null } };
  const until = s.course.validity_months ? new Date(new Date(e.completed_on!).setMonth(new Date(e.completed_on!).getMonth() + s.course.validity_months)).toISOString().slice(0, 10) : null;
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? "https://gravity-sante.vercel.app"}/verifier/${e.certificate_code}`;
  return (
    <div className="mx-auto max-w-2xl" data-attestation>
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <div className="rounded-xl border-2 border-ink bg-white p-10 text-center">
        <p className="text-sm text-muted">{(e.clinic as unknown as { name: string }).name}</p>
        <h1 className="mt-6 text-2xl font-bold">Attestation de formation</h1>
        <p className="mt-8">Nous attestons que</p>
        <p className="mt-2 text-xl font-bold">{(e.person as unknown as { full_name: string }).full_name}</p>
        <p className="mt-4">a suivi avec succès la formation</p>
        <p className="mt-2 text-lg font-semibold">{s.course.title}</p>
        <p className="mt-2 text-sm text-muted">{s.course.hours} heures, le {dateFr(e.completed_on!)}{s.place ? `, ${s.place}` : ""}{s.trainer ? `, formateur : ${s.trainer}` : ""}</p>
        {until && <p className="mt-2 text-sm">Valable jusqu&apos;au {dateFr(until)}</p>}
        <div className="mt-8 flex items-center justify-center gap-4">
          <div className="h-24 w-24" dangerouslySetInnerHTML={{ __html: await qrSvg(url) }} />
          <p className="text-left text-xs text-muted">Vérification : {url}<br />Code {e.certificate_code}</p>
        </div>
      </div>
    </div>
  );
}
