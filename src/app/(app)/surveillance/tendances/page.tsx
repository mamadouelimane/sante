import { Badge, Card, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { LineChart, type Pt } from "@/components/line-chart";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { IDSR_EDIT, IDSR_VIEW } from "@/lib/idsr";
import { SurveillanceNav } from "../nav";

export const metadata = { title: "Tendances épidémiques" };

type Row = { debut: string; annee: number; semaine: number; cas: number; attendu: number | null; seuil: number | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(IDSR_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: diseases } = await supabase.from("idsr_diseases").select("code, name, immediate, alert_threshold").order("sort");
  const list = diseases ?? [];
  const code = list.some((d) => d.code === sp.maladie) ? sp.maladie : list.find((d) => d.code === "paludisme")?.code ?? list[0]?.code;
  const disease = list.find((d) => d.code === code);
  const weeks = [13, 26, 52].includes(Number(sp.semaines)) ? Number(sp.semaines) : 26;
  const { data, error } = code ? await supabase.rpc("idsr_trend", { p_disease: code, p_weeks: weeks }) : { data: [], error: null };
  const rows = ((data ?? []) as Row[]).map((r) => ({ ...r, cas: Number(r.cas), attendu: r.attendu == null ? null : Number(r.attendu), seuil: r.seuil == null ? null : Number(r.seuil) }));
  const label = (r: Row) => `S${String(r.semaine).padStart(2, "0")}`;
  const pts = (f: (r: Row) => number | null): Pt[] => rows.flatMap((r, i) => (f(r) == null ? [] : [{ x: i, y: f(r)!, label: `${label(r)} ${r.annee} : ${f(r)}` }]));
  const over = rows.filter((r) => r.seuil != null && r.cas > r.seuil);
  const fixed = disease && !disease.immediate && disease.alert_threshold > 1 ? rows.filter((r) => r.cas >= disease.alert_threshold) : [];
  const hasHistory = rows.some((r) => r.seuil != null);
  const last = rows.at(-1);

  return (
    <>
      <PageHeader title="Tendances épidémiques" subtitle="Courbe hebdomadaire des cas et seuil épidémique calculé sur l'historique de l'établissement" />
      <SurveillanceNav current="/surveillance/tendances" edit={can(staff, IDSR_EDIT)} />
      {error && <Notice tone="danger">{error.message}</Notice>}
      <form className="mb-6 flex flex-wrap items-end gap-3" data-filtre-tendance>
        <label className="flex flex-col gap-1 text-sm font-medium">Maladie
          <Select name="maladie" defaultValue={code}>{list.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</Select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Période
          <Select name="semaines" defaultValue={String(weeks)}><option value="13">13 semaines</option><option value="26">26 semaines</option><option value="52">52 semaines</option></Select>
        </label>
        <button className="rounded-[10px] bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button>
      </form>
      {over.length > 0 && (
        <Notice tone="danger">
          <span data-depassement>Seuil épidémique dépassé {over.length} semaine(s) sur la période, dont la plus récente : semaine {over.at(-1)!.semaine} de {over.at(-1)!.annee} ({over.at(-1)!.cas} cas pour un seuil de {over.at(-1)!.seuil}). Investigation et alerte du district sanitaire.</span>
        </Notice>
      )}
      {!hasHistory && <Notice tone="info">Seuil épidémique non calculable : il faut au moins deux années d&apos;historique de surveillance dans l&apos;établissement. {disease?.immediate ? "Cette maladie est à notification immédiate : chaque cas est une alerte." : disease && disease.alert_threshold > 1 ? `En attendant, le seuil d'alerte fixe s'applique (${disease.alert_threshold} cas par semaine).` : ""}</Notice>}
      <Card title={`${disease?.name ?? ""} : cas par semaine épidémiologique`}>
        <LineChart title={`Cas hebdomadaires de ${disease?.name ?? ""}`} yMin={0} yLabel="cas" xLabel="semaine"
          xTicks={rows.map((_, i) => i).filter((i) => i % Math.ceil(rows.length / 8) === 0)} xFormat={(v) => (rows[v] ? label(rows[v]) : "")}
          series={[
            { name: "Cas observés", points: pts((r) => r.cas), color: "var(--color-primary)", dots: true, width: 2.5 },
            ...(hasHistory ? [
              { name: "Attendu (moyenne des années précédentes)", points: pts((r) => r.attendu), color: "var(--color-muted)", dashed: true },
              { name: "Seuil épidémique (moyenne + 2 écarts-types)", points: pts((r) => r.seuil), color: "var(--color-danger)", dashed: true },
            ] : []),
            ...(fixed.length || (disease && !disease.immediate && disease.alert_threshold > 1) ? [{ name: `Seuil d'alerte fixe (${disease!.alert_threshold})`, points: rows.map((_, i) => ({ x: i, y: disease!.alert_threshold })), color: "var(--color-warn)", dashed: true, width: 1.5 }] : []),
          ]} />
        <p className="mt-3 text-xs text-muted">
          Méthode : pour chaque semaine, le nombre attendu est la moyenne des cas des mêmes semaines (± 1) des cinq années précédentes ; le seuil épidémique
          est cette moyenne augmentée de deux écarts-types (canal endémique, recommandation OMS-AFRO pour la SIMR). Les cas écartés ne sont pas comptés.
        </p>
      </Card>
      <div className="mt-6">
        <Table head={["Semaine", "Début", "Cas", "Attendu", "Seuil", ""]}>
          {[...rows].reverse().map((r) => (
            <tr key={r.debut} data-semaine={r.semaine}>
              <Td className="font-mono">{label(r)} {r.annee}</Td>
              <Td>{r.debut.split("-").reverse().join("/")}</Td>
              <Td className="font-semibold tabular-nums">{r.cas}</Td>
              <Td className="tabular-nums">{r.attendu ?? "—"}</Td>
              <Td className="tabular-nums">{r.seuil ?? "—"}</Td>
              <Td>{r.seuil != null && r.cas > r.seuil ? <Badge tone="danger">Seuil dépassé</Badge> : r === last ? <Badge tone="info">En cours</Badge> : null}</Td>
            </tr>
          ))}
        </Table>
      </div>
    </>
  );
}
