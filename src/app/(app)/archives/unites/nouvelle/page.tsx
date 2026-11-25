import { Card, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ARCHIVISTS } from "@/lib/archives";
import { ArchivesNav } from "../../nav";
import { UnitFields } from "../unit-fields";
import { saveUnit } from "../../actions";

export const metadata = { title: "Enregistrer une unité d'archives" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: series }, { data: deps }, { data: locs }, { data: me }] = await Promise.all([
    supabase.from("archive_series").select("id, code, title").eq("active", true).order("code"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.from("archive_locations").select("id, code, label").eq("active", true).order("code"),
    supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle(),
  ]);
  return (
    <>
      <PageHeader title="Enregistrer une unité d'archives" subtitle="Dossier, boîte ou registre ; la durée de conservation est calculée d'après sa série" />
      <ArchivesNav current="/archives" archivist={archivist} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(series ?? []).length === 0 && <Notice tone="warn">Le plan de classement est vide : le service des archives doit d&apos;abord charger le référentiel de conservation.</Notice>}
      <form action={saveUnit.bind(null, null)} data-unit-form><Card><UnitFields series={series ?? []} deps={deps ?? []} locs={locs ?? []} archivist={archivist} u={{ department_id: me?.department_id }} /></Card>
        <div className="mt-4"><Submit data-create-unit>Enregistrer</Submit></div></form>
    </>
  );
}
