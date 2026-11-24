import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { INDICATORS, short } from "@/lib/dashboards";
import { saveDepartmentTargets, saveTargets } from "./actions";

export const metadata = { title: "Objectifs de l'année" };
const OK: Record<string, string> = { etablissement: "Objectifs de l'établissement enregistrés.", services: "Objectifs des services enregistrés." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const y0 = new Date().getUTCFullYear();
  const year = Number(sp.annee) >= 2020 && Number(sp.annee) <= 2100 ? Number(sp.annee) : y0;
  const supabase = await createClient();
  const [{ data: tg }, { data: deps }] = await Promise.all([
    supabase.from("dashboard_targets").select("indicator, value").eq("year", year),
    supabase.from("departments").select("id, name, pole, revenue_target, annual_budget").eq("active", true).neq("kind", "administration").order("sort").order("name"),
  ]);
  const T = new Map((tg ?? []).map((t) => [t.indicator as string, Number(t.value)]));
  const total = (deps ?? []).reduce((s, d) => s + Number(d.revenue_target ?? 0), 0);
  return (
    <>
      <PageHeader title="Objectifs de l'année" subtitle="Les repères qui colorent les tableaux de bord : vert atteint, orange à moins de 15 %, rouge au-delà"
        actions={<Link className="text-sm text-primary" href="/tableaux-de-bord">← Tableaux de bord</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Objectifs de l'établissement · ${year}`} actions={<div className="flex gap-2 text-sm">{[y0 - 1, y0, y0 + 1].map((y) => <Link key={y} className={y === year ? "font-semibold text-primary" : "text-muted hover:underline"} href={`?annee=${y}`}>{y}</Link>)}</div>}>
          <form action={saveTargets} className="grid gap-4 sm:grid-cols-2" data-targets-form>
            <input type="hidden" name="year" value={year} />
            {INDICATORS.map((i) => (
              <Field key={i.key} label={i.label} hint={i.hint}>
                <Input name={i.key} inputMode="decimal" defaultValue={T.get(i.key) ?? ""} placeholder="non fixé" />
              </Field>
            ))}
            <div className="sm:col-span-2"><Submit>Enregistrer les objectifs</Submit></div>
          </form>
        </Card>
        <Card title="Objectifs annuels de recettes par service" actions={<span className="text-sm tabular-nums text-muted">Total {short(total)}</span>}>
          <form action={saveDepartmentTargets} data-dep-targets-form>
            <div className="max-h-[32rem] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-xs text-muted"><tr><th className="py-1 font-semibold">Service</th><th className="w-44 font-semibold">Recettes visées (FCFA / an)</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {(deps ?? []).map((d) => (
                    <tr key={d.id}><td className="py-1.5">{d.name}<div className="text-xs text-muted">{d.pole}</div></td>
                      <td><Input name={`dep_${d.id}`} inputMode="numeric" defaultValue={d.revenue_target || ""} placeholder="0" aria-label={`Objectif de ${d.name}`} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4"><Submit>Enregistrer les objectifs des services</Submit></div>
          </form>
        </Card>
      </div>
    </>
  );
}
