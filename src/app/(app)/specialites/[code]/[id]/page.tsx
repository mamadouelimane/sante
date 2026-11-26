import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, LinkButton, Notice, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { LEVEL, SPECIALTIES, formOf } from "@/lib/specialty-forms";

export const metadata = { title: "Examen spécialisé" };
export const dynamic = "force-dynamic";
const label = (k: string) => k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export default async function Page({ params, searchParams }: { params: Promise<{ code: string; id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const { code, id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const { data: e } = await supabase.from("specialty_exams").select("*, patient:patients(id, first_name, last_name, file_number), by:profiles!specialty_exams_created_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!e || !SPECIALTIES[code]) notFound();
  const def = formOf(code, e.form);
  const p = e.patient as { id: string; first_name: string; last_name: string; file_number: string };
  const data = e.data as Record<string, string>, res = e.results as Record<string, unknown>;
  return (
    <>
      <PageHeader title={`${def?.label ?? e.form} · ${fullName(p)}`} subtitle={`${SPECIALTIES[code].label} · ${p.file_number} · ${dateTimeFr(e.created_at)} · ${(e.by as { full_name: string } | null)?.full_name ?? ""}`}
        actions={<><LinkButton variant="secondary" href={`/specialites/${code}?form=${e.form}&patient=${p.id}`}>Nouvel examen pour ce patient</LinkButton><LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier</LinkButton></>} />
      {sp.ok && <Notice tone="ok">Examen enregistré, scores calculés.</Notice>}
      <div className="mb-4" data-level={e.level}><Badge tone={LEVEL[e.level].tone}>{LEVEL[e.level].label}</Badge>{e.target_met === true && <Badge tone="ok">Objectif atteint</Badge>}{e.target_met === false && <Badge tone="warn">Objectif non atteint</Badge>}</div>
      {(e.alerts ?? []).length > 0 && <div className="mb-6 flex flex-col gap-2" data-alerts>{(e.alerts as string[]).map((a, i) => <Notice key={i} tone={e.level === "urgent" && i === 0 ? "danger" : "warn"}>{a}</Notice>)}</div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Résultats calculés">
          <dl className="grid gap-2 text-sm" data-results>{Object.entries(res).filter(([, v]) => v !== null && typeof v !== "object").map(([k, v]) => <div key={k} className="flex justify-between gap-2 border-b border-line pb-1"><dt className="text-muted">{label(k)}</dt><dd className="font-semibold">{typeof v === "boolean" ? (v ? "oui" : "non") : String(v)}</dd></div>)}</dl>
        </Card>
        <Card title="Données saisies">
          <dl className="grid gap-2 text-sm">{(def?.fields ?? []).filter((f) => data[f.k]).map((f) => <div key={f.k} className="flex justify-between gap-2 border-b border-line pb-1"><dt className="text-muted">{f.label}</dt><dd>{f.options?.find(([v]) => v === data[f.k])?.[1] ?? data[f.k]}{f.unit ? ` ${f.unit}` : ""}</dd></div>)}</dl>
          <p className="mt-2 text-xs text-muted">Référentiel : {def?.ref}</p>
        </Card>
      </div>
      <p className="mt-6 text-sm"><Link className="text-primary" href={`/specialites/${code}`}>← {SPECIALTIES[code].label}</Link></p>
    </>
  );
}
