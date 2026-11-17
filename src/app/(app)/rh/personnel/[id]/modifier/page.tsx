import { notFound } from "next/navigation";
import { Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { HR } from "@/lib/types";
import { HrNav } from "../../../nav";
import { updateEmployee } from "../../../actions";
import { EmployeeForm, type Emp } from "../../form";

export const metadata = { title: "Modifier un agent" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(HR);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: e }, { data: deps }, { data: profs }, { data: linked }] = await Promise.all([
    supabase.from("employees").select("*").eq("id", id).maybeSingle(),
    supabase.from("departments").select("id, code, name").order("sort").order("name"),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    supabase.from("employees").select("profile_id").not("profile_id", "is", null).neq("id", id),
  ]);
  if (!e) notFound();
  const used = new Set((linked ?? []).map((l) => l.profile_id));
  return (
    <>
      <PageHeader title={`Modifier — ${e.first_name} ${e.last_name}`} subtitle={e.matricule} />
      <HrNav current="/rh/personnel" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <EmployeeForm action={updateEmployee.bind(null, id)} submit="Enregistrer" e={e as Emp}
        deps={(deps ?? []).map((d) => ({ id: d.id, label: `${d.code ? d.code + " — " : ""}${d.name}` }))}
        profiles={(profs ?? []).filter((p) => !used.has(p.id)).map((p) => ({ id: p.id, label: `${p.full_name} (${p.email})` }))} />
    </>
  );
}
