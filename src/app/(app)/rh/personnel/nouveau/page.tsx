import { Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { HR } from "@/lib/types";
import { HrNav } from "../../nav";
import { createEmployee } from "../../actions";
import { EmployeeForm } from "../form";

export const metadata = { title: "Nouvel agent" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(HR);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: deps }, { data: profs }, { data: linked }] = await Promise.all([
    supabase.from("departments").select("id, code, name").order("sort").order("name"),
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    supabase.from("employees").select("profile_id").not("profile_id", "is", null),
  ]);
  const used = new Set((linked ?? []).map((l) => l.profile_id));
  return (
    <>
      <PageHeader title="Nouvel agent" subtitle="Dossier du personnel" />
      <HrNav current="/rh/personnel" />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <EmployeeForm action={createEmployee} submit="Créer le dossier" e={{ hire_date: todayISO(), contract_type: "cdi", children: 0 }}
        deps={(deps ?? []).map((d) => ({ id: d.id, label: `${d.code ? d.code + " — " : ""}${d.name}` }))}
        profiles={(profs ?? []).filter((p) => !used.has(p.id)).map((p) => ({ id: p.id, label: `${p.full_name} (${p.email})` }))} />
    </>
  );
}
