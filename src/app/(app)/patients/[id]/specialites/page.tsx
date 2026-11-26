import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Notice, PageHeader, Table, Td } from "@/components/ui";
import { LineChart, type Pt } from "@/components/line-chart";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { LEVEL, formByKey } from "@/lib/specialty-forms";

export const metadata = { title: "Évolution des examens spécialisés" };
export const dynamic = "force-dynamic";

type E = { id: string; specialty: string; form: string; level: string; target_met: boolean | null; data: Record<string, string>; results: Record<string, unknown>; created_at: string };
const label = (k: string) => k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^-?\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(",", ".")) : null);

/** Séries numériques d'un même examen répété : résultats calculés et valeurs saisies. */
function seriesOf(exams: E[]) {
  const def = formByKey(exams[0].form)?.def;
  const units = new Map((def?.fields ?? []).filter((f) => f.type === "num").map((f) => [f.k, { label: f.label, unit: f.unit }]));
  const keys = new Map<string, { label: string; unit?: string; from: "results" | "data" }>();
  for (const e of exams) {
    for (const [k, v] of Object.entries(e.results ?? {})) if (num(v) !== null) keys.set(`r:${k}`, { label: label(k), from: "results" });
    for (const [k, v] of Object.entries(e.data ?? {})) if (units.has(k) && num(v) !== null) keys.set(`d:${k}`, { ...units.get(k)!, from: "data" });
  }
  return [...keys.entries()].map(([key, meta]) => {
    const k = key.slice(2);
    const points: Pt[] = exams.flatMap((e) => {
      const v = num(meta.from === "results" ? e.results?.[k] : e.data?.[k]);
      return v === null ? [] : [{ x: new Date(e.created_at).getTime(), y: v, label: `${dateFr(e.created_at)} : ${v}${meta.unit ? ` ${meta.unit}` : ""}` }];
    });
    return { key, ...meta, points };
  }).filter((s) => s.points.length >= 2 && new Set(s.points.map((p) => p.y)).size > 1);
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: p }, { data }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", id).maybeSingle(),
    supabase.from("specialty_exams").select("id, specialty, form, level, target_met, data, results, created_at").eq("patient_id", id).order("created_at").limit(500),
  ]);
  if (!p) notFound();
  const byForm = new Map<string, E[]>();
  for (const e of (data ?? []) as E[]) byForm.set(e.form, [...(byForm.get(e.form) ?? []), e]);
  const groups = [...byForm.values()].sort((a, b) => b.at(-1)!.created_at.localeCompare(a.at(-1)!.created_at));
  return (
    <>
      <PageHeader title={`Examens spécialisés · ${fullName(p)}`} subtitle={`${p.file_number} · évolution des scores et des mesures, du plus récent au plus ancien`}
        actions={<Link className="text-sm font-semibold text-primary" href={`/patients/${id}`}>← Dossier</Link>} />
      {groups.length === 0 && <Notice tone="info">Aucun examen spécialisé pour ce patient.</Notice>}
      <div className="flex flex-col gap-6">
        {groups.map((exams) => {
          const f = formByKey(exams[0].form);
          const series = seriesOf(exams);
          const t0 = exams[0].created_at;
          return (
            <div key={exams[0].form} data-evolution={exams[0].form}><Card title={`${f?.def.label ?? exams[0].form} · ${f?.specialty.label ?? ""}`}>
              {series.length > 0 && (
                <div className="mb-4 grid gap-4 lg:grid-cols-2">
                  {series.slice(0, 6).map((s) => (
                    <div key={s.key} data-courbe={s.key}>
                      <p className="mb-1 text-sm font-semibold">{s.label}{s.unit ? ` (${s.unit})` : ""}</p>
                      <LineChart title={s.label} height={180} series={[{ name: s.label, points: s.points, color: "var(--color-primary)", dots: true }]}
                        xFormat={(v) => dateFr(new Date(v).toISOString())} xTicks={s.points.length <= 6 ? s.points.map((pt) => pt.x) : undefined} />
                    </div>
                  ))}
                </div>
              )}
              <Table head={["Date", "Niveau", "Objectif", ""]}>
                {[...exams].reverse().map((e) => (
                  <tr key={e.id}>
                    <Td>{dateFr(e.created_at)}</Td>
                    <Td><Badge tone={LEVEL[e.level]?.tone}>{LEVEL[e.level]?.label ?? e.level}</Badge></Td>
                    <Td>{e.target_met === true ? "Atteint" : e.target_met === false ? "Non atteint" : "—"}</Td>
                    <Td><Link className="text-primary" href={`/specialites/${e.specialty}/${e.id}`}>Détail</Link></Td>
                  </tr>
                ))}
              </Table>
              <p className="mt-2 text-xs text-muted">{exams.length} examen(s) depuis le {dateFr(t0)}.</p>
            </Card></div>
          );
        })}
      </div>
    </>
  );
}
