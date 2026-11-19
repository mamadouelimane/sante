import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Input, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { QC_LEVEL, QC_STATUS, WESTGARD, leveyJenningsSvg } from "@/lib/qc";
import { correctiveAction, toggleMaterial } from "../actions";

export const metadata = { title: "Contrôle qualité — lot" };
const fr = (v: number | null | undefined) => (v === null || v === undefined ? "—" : String(v).replace(".", ","));

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "direction", "qualite", "medecin"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: m } = await supabase.from("lab_qc_materials").select("id, parameter, level, name, lot, expires_on, target_mean, target_sd, unit, analyzer, active, created_at, test:lab_tests(name)").eq("id", id).maybeSingle();
  if (!m) notFound();
  const [{ data: runs }, { data: stats }] = await Promise.all([
    supabase.from("lab_qc_runs").select("id, value, z, status, rules, run_at, analyzer, corrective_action, reviewed_at, by:profiles!lab_qc_runs_created_by_fkey(full_name), reviewer:profiles!lab_qc_runs_reviewed_by_fkey(full_name)").eq("material_id", id).order("run_at", { ascending: false }).limit(60),
    supabase.rpc("lab_qc_stats", { p_material: id }),
  ]);
  type R = { id: string; value: number; z: number; status: string; rules: string[]; run_at: string; analyzer: string | null; corrective_action: string | null; reviewed_at: string | null; by: { full_name: string } | null; reviewer: { full_name: string } | null };
  const list = (runs ?? []) as unknown as R[];
  const chrono = [...list].reverse();
  const st = (stats ?? {}) as { n?: number; moyenne?: number; ecart_type?: number; cv?: number; rejets?: number; alertes?: number; sans_action?: number };
  const write = can(staff, ["admin", "labo"]);
  const test = (m.test as unknown as { name: string } | null)?.name;
  const bias = st.moyenne !== undefined && st.moyenne !== null ? Math.round(((st.moyenne - m.target_mean) / m.target_mean) * 1000) / 10 : null;

  return (
    <>
      <PageHeader title={`${test} · ${m.parameter} — niveau ${QC_LEVEL[m.level].toLowerCase()}`}
        subtitle={`${m.name} · lot ${m.lot}${m.expires_on ? ` · péremption ${dateFr(m.expires_on)}` : ""} · cible ${fr(m.target_mean)} ± ${fr(m.target_sd)} ${m.unit ?? ""}${m.analyzer ? ` · ${m.analyzer}` : ""}`}
        actions={<>
          {!m.active && <Badge>Lot désactivé</Badge>}
          {write && <form action={toggleMaterial.bind(null, id, !m.active)}><Submit variant="secondary" pendingText="…">{m.active ? "Désactiver le lot" : "Réactiver le lot"}</Submit></form>}
          <Link className="text-sm text-primary" href="/labo/qualite">Contrôle qualité</Link>
        </>} />
      {sp.ok === "action" && <Notice tone="ok">Action corrective enregistrée.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-stats>
        <Stat label="Passages acceptés ou en alerte" value={st.n ?? 0} hint={`${st.rejets ?? 0} rejet(s) · ${st.alertes ?? 0} alerte(s)`} />
        <Stat label="Moyenne observée" value={`${fr(st.moyenne)} ${m.unit ?? ""}`} hint={bias !== null ? `biais ${bias > 0 ? "+" : ""}${fr(bias)} % par rapport à la cible` : undefined} />
        <Stat label="Écart type observé" value={fr(st.ecart_type)} hint={`cible ${fr(m.target_sd)}`} />
        <Stat label="Coefficient de variation" value={st.cv !== undefined && st.cv !== null ? `${fr(st.cv)} %` : "—"} hint={(st.sans_action ?? 0) > 0 ? `${st.sans_action} rejet(s) sans action corrective` : undefined} />
      </div>
      <Card title="Graphique de Levey-Jennings" className="mb-6">
        {chrono.length ? <div data-levey-jennings dangerouslySetInnerHTML={{ __html: leveyJenningsSvg(chrono.map((r) => ({ value: Number(r.value), z: Number(r.z), status: r.status, run_at: r.run_at })), Number(m.target_mean), Number(m.target_sd), m.unit ?? "") }} />
          : <p className="text-sm text-muted">Aucun passage pour ce lot.</p>}
      </Card>
      <Table head={["Date", "Valeur", "z", "Statut", "Règles", "Action corrective", "Saisi par"]} empty="Aucun passage.">
        {list.map((r) => (
          <tr key={r.id} data-passage={r.status}>
            <Td>{dateTimeFr(r.run_at)}</Td><Td className="tabular-nums">{fr(r.value)}</Td><Td className="tabular-nums">{fr(r.z)}</Td>
            <Td><Badge tone={QC_STATUS[r.status]?.tone}>{QC_STATUS[r.status]?.label}</Badge></Td>
            <Td className="text-xs">{r.rules.map((k) => <span key={k} title={WESTGARD[k]} className="mr-1 font-mono">{k}</span>)}</Td>
            <Td className="text-sm">
              {r.corrective_action ? <>{r.corrective_action}<span className="block text-xs text-muted">{r.reviewer?.full_name} · {r.reviewed_at ? dateTimeFr(r.reviewed_at) : ""}</span></>
                : r.status === "rejete" && write ? (
                  <form action={correctiveAction.bind(null, id, r.id)} className="flex gap-2">
                    <Input name="corrective_action" required minLength={5} placeholder="Recalibration, nouveau flacon, maintenance…" className="w-64" />
                    <Submit className="px-3 py-1">OK</Submit>
                  </form>
                ) : r.status === "rejete" ? <span className="text-danger">À documenter</span> : "—"}
            </Td>
            <Td>{r.by?.full_name ?? "—"}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
