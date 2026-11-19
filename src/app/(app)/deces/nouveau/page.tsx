import Link from "next/link";
import { Card, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { IcdDatalist } from "@/components/diagnoses-panel";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, fullName } from "@/lib/format";
import { DeathFields } from "../death-form";
import { createDeath } from "../actions";

export const metadata = { title: "Déclaration de décès" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin"]);
  const sp = await searchParams;
  if (!sp.patient) return <Notice tone="warn">Ouvrez la déclaration depuis le séjour, les urgences ou le dossier du patient.</Notice>;
  const supabase = await createClient();
  const [{ data: p }, { data: adm }, { data: er }, { data: existing }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, birth_date, sex").eq("id", sp.patient).maybeSingle(),
    supabase.from("admissions").select("id, diagnosis, icd_code").eq("patient_id", sp.patient).eq("status", "en_cours").maybeSingle(),
    supabase.from("er_visits").select("id").eq("patient_id", sp.patient).neq("status", "sorti").maybeSingle(),
    supabase.from("death_certificates").select("id").eq("patient_id", sp.patient).maybeSingle(),
  ]);
  if (!p) return <Notice tone="danger">Patient introuvable.</Notice>;
  if (existing) return <Notice tone="warn">Un certificat de décès existe déjà : <Link className="underline" href={`/deces/${existing.id}`}>l&apos;ouvrir</Link>.</Notice>;
  const a = age(p.birth_date);
  return (
    <>
      <PageHeader title="Certificat médical de décès" subtitle={`${fullName(p)} · ${p.file_number}${a !== null ? ` · ${a} ans` : ""}`} actions={<Link className="text-sm text-primary" href={`/patients/${p.id}`}>Dossier patient</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card>
        <form action={createDeath} className="flex flex-col gap-4">
          <input type="hidden" name="patient_id" value={p.id} />
          {adm && <input type="hidden" name="admission_id" value={adm.id} />}
          {er && <input type="hidden" name="er_visit_id" value={er.id} />}
          <DeathFields d={{ place: adm ? "hospitalisation" : er ? "urgences" : "autre", cause_a: adm?.diagnosis ?? null }} femaleOfAge={p.sex === "F" && a !== null && a >= 10 && a <= 54} />
          <div><Submit>Enregistrer le brouillon</Submit></div>
        </form>
      </Card>
      <IcdDatalist />
    </>
  );
}
