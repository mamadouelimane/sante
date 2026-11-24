import { notFound } from "next/navigation";
import { LinkButton, Notice, PageHeader } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";

export async function careContext(id: string) {
  const supabase = await createClient();
  const { data: a } = await supabase.from("admissions").select("id, status, admitted_at, patient:patients(id, first_name, last_name, file_number, birth_date), ward:wards(name)").eq("id", id).maybeSingle();
  if (!a) notFound();
  return { supabase, a, p: a.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string; birth_date: string | null }, open: a.status === "en_cours" };
}

export function CareHeader({ title, id, p, ward, sp, ok }: { title: string; id: string; p: { first_name: string; last_name: string; file_number: string }; ward: string; sp: Record<string, string>; ok: Record<string, string> }) {
  return (
    <>
      <PageHeader title={`${title} — ${fullName(p)}`} subtitle={`${p.file_number} · ${ward}`}
        actions={<><LinkButton variant="secondary" href={`/admissions/${id}/reanimation`}>Réanimation</LinkButton><LinkButton variant="secondary" href={`/admissions/${id}/kine`}>Kinésithérapie</LinkButton><LinkButton variant="secondary" href={`/admissions/${id}/nutrition`}>Nutrition</LinkButton><LinkButton variant="secondary" href={`/admissions/${id}`}>Séjour</LinkButton></>} />
      {sp.ok && ok[sp.ok] && <Notice tone="ok">{ok[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
    </>
  );
}
