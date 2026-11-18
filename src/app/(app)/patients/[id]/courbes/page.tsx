import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { LineChart, type Pt } from "@/components/line-chart";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { monthsBetween, refCurve, weightStatus } from "@/lib/growth";

export const metadata = { title: "Courbes" };

type V = { taken_at: string; sys: number | null; dia: number | null; hr: number | null; temp: number | null; spo2: number | null; weight: number | null; news2: number | null };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: p }, { data: vit }, { data: nb }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, sex, birth_date").eq("id", id).maybeSingle(),
    supabase.from("vitals").select("taken_at, sys, dia, hr, temp, spo2, weight, news2").eq("patient_id", id).order("taken_at", { ascending: false }).limit(60),
    supabase.from("newborns").select("weight_g, delivery:deliveries(delivered_at)").eq("patient_id", id).limit(1),
  ]);
  if (!p) notFound();
  const vitals = ((vit ?? []) as V[]).reverse();
  const t0 = vitals.length ? new Date(vitals[0].taken_at).getTime() : 0;
  const hours = (d: string) => (new Date(d).getTime() - t0) / 3_600_000;
  const span = vitals.length ? hours(vitals[vitals.length - 1].taken_at) : 0;
  const unit = span > 72 ? 24 : 1;
  const xf = (v: number) => (unit === 24 ? `J${Math.round(v / 24)}` : `${Math.round(v)} h`);
  const series = (k: keyof V): Pt[] => vitals.filter((v) => v[k] != null).map((v) => ({ x: hours(v.taken_at), y: Number(v[k]), label: `${dateFr(v.taken_at)} : ${v[k]}` }));

  // croissance (moins de 5 ans)
  const months = p.birth_date ? monthsBetween(p.birth_date, new Date().toISOString()) : null;
  const child = months !== null && months <= 60 && (p.sex === "M" || p.sex === "F");
  const birthWeight = (nb ?? [])[0] as unknown as { weight_g: number | null; delivery: { delivered_at: string } | null } | undefined;
  const weights: Pt[] = child ? [
    ...(birthWeight?.weight_g ? [{ x: 0, y: birthWeight.weight_g / 1000, label: `Naissance : ${birthWeight.weight_g / 1000} kg` }] : []),
    ...vitals.filter((v) => v.weight != null).map((v) => ({ x: Math.round(monthsBetween(p.birth_date!, v.taken_at) * 10) / 10, y: Number(v.weight), label: `${dateFr(v.taken_at)} : ${v.weight} kg` })),
  ] : [];
  const last = weights[weights.length - 1];
  const status = child && last ? weightStatus(p.sex as "M" | "F", last.x, last.y) : null;
  const sex = (p.sex === "F" ? "F" : "M") as "M" | "F";

  return (
    <>
      <PageHeader title={`Courbes — ${fullName(p)}`} subtitle={`${p.file_number}${p.birth_date ? ` · né(e) le ${dateFr(p.birth_date)}` : ""}`}
        actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>← Dossier</Link>} />
      {child && (
        <Card title="Croissance : poids pour l'âge (normes OMS)" className="mb-6">
          {status && <div className="mb-3" data-growth={status.tone}><Badge tone={status.tone}>{status.label}</Badge> <span className="text-sm text-muted">dernière pesée : {last.y} kg à {Math.round(last.x)} mois</span></div>}
          <LineChart title="Poids pour l'âge" yLabel="kg" xLabel="âge (mois)" xTicks={[0, 6, 12, 18, 24, 36, 48, 60]} yMin={0}
            series={[
              { name: "−3 ET", points: refCurve(sex, "m3"), color: "var(--color-danger)", dashed: true, width: 1.5 },
              { name: "−2 ET", points: refCurve(sex, "m2"), color: "var(--color-warn)", dashed: true, width: 1.5 },
              { name: "Médiane", points: refCurve(sex, "med"), color: "var(--color-ok)", width: 1.5 },
              { name: "+2 ET", points: refCurve(sex, "p2"), color: "var(--color-info)", dashed: true, width: 1.5 },
              { name: "Poids de l'enfant", points: weights, color: "var(--color-ink)", dots: true, width: 2.5 },
            ]} />
          {weights.length === 0 && <p className="mt-2 text-sm text-muted">Aucune pesée : le poids se saisit avec les constantes.</p>}
        </Card>
      )}
      {vitals.length === 0 ? <Notice tone="info">Aucune constante enregistrée pour ce patient.</Notice> : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Température (°C)"><LineChart title="Température" xFormat={xf} band={{ from: 36, to: 37.5, color: "var(--color-ok-soft)" }} yMin={35} yMax={41}
            series={[{ name: "Température", points: series("temp"), color: "var(--color-danger)", dots: true }]} /></Card>
          <Card title="Tension artérielle (mmHg)"><LineChart title="Tension artérielle" xFormat={xf} yMin={40}
            series={[{ name: "Systolique", points: series("sys"), color: "var(--color-primary)", dots: true }, { name: "Diastolique", points: series("dia"), color: "var(--color-info)", dots: true }]} /></Card>
          <Card title="Fréquence cardiaque (/min)"><LineChart title="Fréquence cardiaque" xFormat={xf} band={{ from: 60, to: 100, color: "var(--color-ok-soft)" }}
            series={[{ name: "Pouls", points: series("hr"), color: "var(--color-accent)", dots: true }]} /></Card>
          <Card title="Saturation et score NEWS2"><LineChart title="Saturation" xFormat={xf} yMin={0} yMax={100}
            series={[{ name: "SpO2 (%)", points: series("spo2"), color: "var(--color-info)", dots: true }, { name: "NEWS2 × 10", points: series("news2").map((x) => ({ ...x, y: x.y * 10, label: `NEWS2 ${x.y}` })), color: "var(--color-danger)", dashed: true, dots: true }]} /></Card>
        </div>
      )}
    </>
  );
}
