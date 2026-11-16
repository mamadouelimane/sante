import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { days, fullName } from "@/lib/format";
import { BED_STATUS } from "@/lib/labels";
import { WARD_ROLES } from "@/lib/types";
import { setBedStatus } from "../admissions/actions";

export const metadata = { title: "Lits" };
const CELL: Record<string, string> = {
  libre: "border-ok/40 bg-ok-soft",
  occupe: "border-primary/40 bg-primary-soft",
  nettoyage: "border-warn/40 bg-warn-soft",
  bloque: "border-danger/40 bg-danger-soft",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...WARD_ROLES, "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: wards }, { data: beds }, { data: stays }] = await Promise.all([
    supabase.from("wards").select("id, name, kind").eq("active", true).order("name"),
    supabase.from("beds").select("id, ward_id, number, room, status").order("number"),
    supabase.from("admissions").select("id, bed_id, admitted_at, patient:patients(first_name, last_name, allergies)").eq("status", "en_cours"),
  ]);
  type S = { id: string; bed_id: string | null; admitted_at: string; patient: { first_name: string; last_name: string; allergies: string[] } | null };
  const stayByBed = new Map(((stays ?? []) as unknown as S[]).filter((s) => s.bed_id).map((s) => [s.bed_id!, s]));
  const all = beds ?? [];
  const count = (st: string) => all.filter((b) => b.status === st).length;
  const writable = can(staff, WARD_ROLES);

  return (
    <>
      <PageHeader title="Tableau des lits" subtitle="Occupation en temps réel, par unité"
        actions={<><LinkButton variant="secondary" href="/secours">Fiche de secours</LinkButton><LinkButton variant="secondary" href="/admissions">Hospitalisations</LinkButton>{writable && <LinkButton href="/admissions/nouvelle">+ Admission</LinkButton>}</>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Occupés" value={count("occupe")} hint={all.length ? `${Math.round((count("occupe") * 100) / all.length)} % d'occupation` : undefined} />
        <Stat label="Libres" value={count("libre")} />
        <Stat label="En nettoyage" value={count("nettoyage")} hint="à remettre en service" />
        <Stat label="Bloqués" value={count("bloque")} hint="travaux, panne, isolement" />
      </div>
      <div className="flex flex-col gap-6">
        {(wards ?? []).map((w) => {
          const list = all.filter((b) => b.ward_id === w.id);
          const occ = list.filter((b) => b.status === "occupe").length;
          return (
            <section key={w.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">{w.name}</h2>
                <span className="text-sm text-muted">{occ} / {list.length} occupés</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {list.map((b) => {
                  const s = stayByBed.get(b.id);
                  return (
                    <div key={b.id} data-bed={b.number} className={`flex min-h-24 flex-col rounded-lg border p-2 text-xs ${CELL[b.status]}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold">{b.number}</span>
                        <Badge tone={BED_STATUS[b.status]?.tone}>{BED_STATUS[b.status]?.label}</Badge>
                      </div>
                      {s ? (
                        <Link href={`/admissions/${s.id}`} className="mt-1 font-semibold text-primary">
                          {fullName(s.patient)}
                          <span className="block font-normal text-muted">J{days(s.admitted_at)}</span>
                          {(s.patient?.allergies ?? []).length > 0 && <span className="block text-danger">⚠ allergie</span>}
                        </Link>
                      ) : <span className="mt-1 text-muted">{b.room ?? ""}</span>}
                      {writable && b.status !== "occupe" && (
                        <div className="mt-auto flex flex-wrap gap-1 pt-2">
                          {b.status !== "libre" && <form action={setBedStatus.bind(null, b.id, "libre")}><Submit variant="secondary" className="px-2 py-0.5 text-xs" pendingText="…">{b.status === "nettoyage" ? "Nettoyé" : "Débloquer"}</Submit></form>}
                          {b.status === "libre" && <form action={setBedStatus.bind(null, b.id, "bloque")}><Submit variant="ghost" className="px-2 py-0.5 text-xs" pendingText="…">Bloquer</Submit></form>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
