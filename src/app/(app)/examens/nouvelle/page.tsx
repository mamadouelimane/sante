import Link from "next/link";
import { Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, fullName } from "@/lib/format";
import { RETOUR_DOSSIER } from "@/lib/retour";
import { requestExams } from "../actions";
import { ExamBasket } from "./basket";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  if (!sp.patient) return <Notice tone="warn">Ouvrez le panier d&apos;examens depuis le dossier d&apos;un patient.</Notice>;
  const supabase = await createClient();
  const [{ data: p }, { data: tests }, { data: exams }, { data: sets }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, sex, birth_date, allergies").eq("id", sp.patient).maybeSingle(),
    supabase.from("lab_tests").select("id, name, category, price").eq("active", true).order("name"),
    supabase.from("imaging_exams").select("id, name, modality, price").eq("active", true).order("name"),
    supabase.from("order_sets").select("id, name, lab_test_ids, imaging_exam_ids").order("name"),
  ]);
  if (!p) return <Notice tone="danger">Patient introuvable.</Notice>;
  const years = age(p.birth_date);
  const hidden: Record<string, string> = { patient_id: p.id };
  if (sp.retour === RETOUR_DOSSIER) hidden.retour = RETOUR_DOSSIER;
  return (
    <>
      <PageHeader title="Demande d'examens" subtitle={`${fullName(p)} · ${p.file_number}${years !== null ? ` · ${years} ans` : ""}`}
        actions={<Link className="text-sm text-primary" href={`/patients/${p.id}`}>Dossier patient</Link>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <ExamBasket tests={tests ?? []} exams={exams ?? []} sets={(sets ?? []) as { id: string; name: string; lab_test_ids: string[]; imaging_exam_ids: string[] }[]}
        fertile={p.sex === "F" && years !== null && years >= 12 && years <= 50} allergies={p.allergies ?? []} hidden={hidden} action={requestExams} />
    </>
  );
}
