import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { paramsOf } from "@/lib/lab";
import { QC_LEVEL, QC_STATUS, QC_TODAY, WESTGARD } from "@/lib/qc";
import { addMaterial, addRuns } from "./actions";

export const metadata = { title: "Contrôle qualité du laboratoire" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "direction", "qualite", "medecin"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const write = can(staff, ["admin", "labo"]);
  const [{ data: mats }, { data: tests }, { data: runs }] = await Promise.all([
    supabase.from("lab_qc_materials").select("id, test_id, parameter, level, name, lot, expires_on, target_mean, target_sd, unit, analyzer, active, test:lab_tests(name)").order("created_at"),
    supabase.from("lab_tests").select("id, name, parameters").eq("active", true).order("name"),
    supabase.from("lab_qc_runs").select("id, material_id, value, z, status, rules, run_at, corrective_action").gte("run_at", new Date(Date.now() - 31 * 86_400_000).toISOString()).order("run_at", { ascending: false }),
  ]);
  type M = { id: string; test_id: string; parameter: string; level: string; name: string; lot: string; expires_on: string | null; target_mean: number; target_sd: number; unit: string | null; analyzer: string | null; active: boolean; test: { name: string } | null };
  type R = { id: string; material_id: string; value: number; z: number; status: string; rules: string[]; run_at: string; corrective_action: string | null };
  const list = (mats ?? []) as unknown as M[];
  const active = list.filter((m) => m.active);
  const rr = (runs ?? []) as R[];
  const testIds = [...new Set(active.map((m) => m.test_id))];
  const { data: today } = testIds.length ? await supabase.rpc("lab_qc_today", { p_tests: testIds }) : { data: [] };
  const todayBy = new Map(((today ?? []) as { test_id: string; status: string; detail: string | null }[]).map((t) => [t.test_id, t]));
  const last = (id: string) => rr.find((r) => r.material_id === id);
  const todayStr = new Date().toISOString().slice(0, 10);
  const pending = rr.filter((r) => r.status === "rejete" && !r.corrective_action);
  const month = rr.length, rejects = rr.filter((r) => r.status === "rejete").length;

  return (
    <>
      <PageHeader title="Contrôle qualité interne" subtitle="Levey-Jennings et règles de Westgard · 30 derniers jours" actions={<Link className="text-sm text-primary" href="/labo">Laboratoire</Link>} />
      {sp.ok === "materiau" && <Notice tone="ok">Matériau de contrôle ajouté.</Notice>}
      {sp.serie && <Notice tone={Number(sp.rejets) > 0 ? "danger" : Number(sp.alertes) > 0 ? "warn" : "ok"}>
        {sp.serie} contrôle(s) enregistré(s){Number(sp.rejets) > 0 ? ` — ${sp.rejets} REJETÉ(S) : ne validez pas les résultats patients de ces examens avant l'action corrective.` : Number(sp.alertes) > 0 ? ` — ${sp.alertes} en alerte 1-2s : surveillez la série.` : " — série conforme."}
      </Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {pending.length > 0 && <Notice tone="danger">{pending.length} contrôle(s) rejeté(s) sans action corrective documentée.</Notice>}

      <div className="mb-6 flex flex-wrap gap-2" data-cq-jour>
        {testIds.map((t) => {
          const s = todayBy.get(t);
          const name = active.find((m) => m.test_id === t)?.test?.name;
          return <Badge key={t} tone={QC_TODAY[s?.status ?? "aucun"]?.tone}>{name} : {QC_TODAY[s?.status ?? "aucun"]?.label}</Badge>;
        })}
        {testIds.length > 0 && <span className="text-sm text-muted">· {month} passages sur 30 jours, {rejects} rejet(s)</span>}
      </div>

      {write && active.length > 0 && (
        <Card title={`Série du jour — ${dateFr(todayStr)}`} className="mb-6">
          <form action={addRuns} className="flex flex-col gap-3">
            <Table head={["Examen · paramètre", "Niveau", "Lot", "Cible (± 2 s)", "Dernier passage", "Valeur mesurée"]}>
              {active.map((m) => {
                const l = last(m.id);
                const exp = m.expires_on && m.expires_on < todayStr;
                return (
                  <tr key={m.id} data-materiau={`${m.parameter}-${m.level}`}>
                    <Td><Link className="text-primary" href={`/labo/qualite/${m.id}`}>{m.test?.name} · {m.parameter}</Link></Td>
                    <Td>{QC_LEVEL[m.level]}</Td>
                    <Td>{m.lot}{exp ? <> <Badge tone="danger">périmé</Badge></> : m.expires_on ? <span className="text-xs text-muted"> (→ {dateFr(m.expires_on)})</span> : null}</Td>
                    <Td className="tabular-nums">{String(m.target_mean).replace(".", ",")} ({String(Math.round((m.target_mean - 2 * m.target_sd) * 100) / 100).replace(".", ",")} – {String(Math.round((m.target_mean + 2 * m.target_sd) * 100) / 100).replace(".", ",")}) {m.unit ?? ""}</Td>
                    <Td>{l ? <><Badge tone={QC_STATUS[l.status]?.tone}>{QC_STATUS[l.status]?.label}</Badge> <span className="text-xs text-muted">{dateTimeFr(l.run_at)}</span></> : <span className="text-muted">—</span>}</Td>
                    <Td><Input name={`v__${m.id}`} inputMode="decimal" className="w-28" /></Td>
                  </tr>
                );
              })}
            </Table>
            <div className="flex items-end gap-3">
              <Field label="Automate (facultatif)"><Input name="analyzer" placeholder="Mindray BC-30" /></Field>
              <Submit>Enregistrer la série</Submit>
            </div>
          </form>
        </Card>
      )}

      {active.length === 0 && <p className="mb-6 text-sm text-muted">Aucun matériau de contrôle : ajoutez les contrôles (niveaux bas, normal, haut) de vos automates pour suivre leur justesse chaque jour.</p>}

      {list.some((m) => !m.active) && (
        <p className="mb-6 text-sm text-muted">Lots désactivés : {list.filter((m) => !m.active).map((m, i) => <span key={m.id}>{i > 0 && ", "}<Link className="text-primary" href={`/labo/qualite/${m.id}`}>{m.test?.name} · {m.parameter} {QC_LEVEL[m.level]} ({m.lot})</Link></span>)}</p>
      )}

      {write && (
        <Card title="Nouveau matériau de contrôle (lot)" className="mb-6">
          <form action={addMaterial} className="grid gap-3 sm:grid-cols-4">
            <Field label="Examen et paramètre" className="sm:col-span-2"><Select name="target" required><option value="">—</option>
              {(tests ?? []).flatMap((t) => paramsOf(t.parameters).map((p) => <option key={`${t.id}::${p.name}`} value={`${t.id}::${p.name}`}>{t.name} · {p.name}{p.unit ? ` (${p.unit})` : ""}</option>))}
            </Select></Field>
            <Field label="Niveau"><Select name="level" defaultValue="normal"><option value="bas">Bas</option><option value="normal">Normal</option><option value="haut">Haut</option></Select></Field>
            <Field label="Unité"><Input name="unit" placeholder="g/dL" /></Field>
            <Field label="Nom du contrôle" className="sm:col-span-2"><Input name="name" required placeholder="Sang de contrôle niveau 2" /></Field>
            <Field label="N° de lot"><Input name="lot" required /></Field>
            <Field label="Péremption"><Input name="expires_on" type="date" /></Field>
            <Field label="Moyenne cible"><Input name="target_mean" inputMode="decimal" required /></Field>
            <Field label="Écart type cible"><Input name="target_sd" inputMode="decimal" required /></Field>
            <Field label="Automate"><Input name="analyzer" /></Field>
            <div className="flex items-end"><Submit>Ajouter</Submit></div>
          </form>
        </Card>
      )}

      <Card title="Règles de Westgard appliquées">
        <ul className="list-disc pl-5 text-sm text-muted">
          {Object.entries(WESTGARD).map(([k, v]) => <li key={k}><b className="text-ink">{k}</b> : {v}{k === "1-2s" ? "" : " → rejet de la série"}</li>)}
        </ul>
      </Card>
    </>
  );
}
