import Link from "next/link";
import { Card, PageHeader, Stat } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PROGRAM } from "@/lib/programs";

export const metadata = { title: "Programmes de santé" };

export default async function Page() {
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const supabase = await createClient();
  const dash = await Promise.all(Object.keys(PROGRAM).map(async (k) => [k, (await supabase.rpc("program_dashboard", { p_program: k })).data] as const));
  return (
    <>
      <PageHeader title="Programmes de santé" subtitle="Registres et cohortes : tuberculose, VIH, diabète, hypertension, drépanocytose" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {dash.map(([k, d]) => (
          <Card key={k} title={PROGRAM[k].label} actions={<Link className="text-sm text-primary" href={`/programmes/${k}`}>Registre</Link>}>
            <div className="grid grid-cols-3 gap-2" data-carte-programme={k}>
              <Stat label="File active" value={<span data-actifs={d?.actifs ?? 0}>{d?.actifs ?? 0}</span>} />
              <Stat label="Perdus de vue" value={d?.perdus ?? 0} />
              <Stat label="Nouveaux (90 j)" value={d?.nouveaux_90j ?? 0} />
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
