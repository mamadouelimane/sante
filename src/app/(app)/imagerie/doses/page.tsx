import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { saveDrl } from "../safety-actions";

export const metadata = { title: "Registre des doses" };
export const dynamic = "force-dynamic";
const like = (name: string, pattern: string) => new RegExp("^" + pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "i").test(name);
const median = (a: number[]) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "imagerie", "direction", "qualite"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 90 * 864e5).toISOString();
  const [{ data: drl }, { data: rows }] = await Promise.all([
    supabase.from("imaging_drl").select("*").order("exam_pattern"),
    supabase.from("imaging_orders").select("id, number, exam_name, performed_at, ctdivol, dlp, dap, patient:patients(first_name, last_name)").eq("ionizing", true).in("status", ["realisee", "validee"]).gte("performed_at", since).order("performed_at", { ascending: false }).limit(500),
  ]);
  const ref = (name: string, metric: string) => (drl ?? []).find((r) => r.metric === metric && like(name, r.exam_pattern));
  const over = (o: { exam_name: string; dlp: number | null; dap: number | null; ctdivol: number | null }) =>
    (["dlp", "dap", "ctdivol"] as const).some((m) => o[m] != null && ref(o.exam_name, m) && Number(o[m]) > Number(ref(o.exam_name, m)!.value));
  const missing = (rows ?? []).filter((o) => o.dlp == null && o.dap == null).length;
  return (
    <>
      <PageHeader title="Registre des doses et niveaux de référence" subtitle="Optimisation de la radioprotection : chaque examen irradiant est comparé au niveau de référence diagnostique (NRD)"
        actions={<LinkButton variant="secondary" href="/imagerie/indicateurs">Indicateurs</LinkButton>} />
      {sp.ok && <Notice tone="ok">Niveau de référence enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Médianes des 90 derniers jours comparées aux NRD" className="mb-6">
        <Table head={["Examen (motif)", "Indicateur", "NRD", "Médiane locale", "Examens", ""]} empty="Aucun niveau de référence.">
          {(drl ?? []).map((r) => {
            const vals = (rows ?? []).filter((o) => like(o.exam_name, r.exam_pattern) && o[r.metric as "dlp"] != null).map((o) => Number(o[r.metric as "dlp"]));
            const m = median(vals);
            return (
              <tr key={r.id} data-drl={r.exam_pattern + "|" + r.metric}>
                <Td>{r.exam_pattern.replace(/%/g, "…")}</Td><Td>{{ dlp: "PDL", dap: "PDS", ctdivol: "CTDIvol" }[r.metric as "dlp"]}</Td>
                <Td>{String(r.value).replace(".", ",")} {r.unit}</Td><Td>{m == null ? "—" : `${String(Math.round(m * 100) / 100).replace(".", ",")} ${r.unit}`}</Td><Td>{vals.length}</Td>
                <Td>{m != null && (m > Number(r.value) ? <Badge tone="danger">Au-dessus : revoir les protocoles</Badge> : <Badge tone="ok">Conforme</Badge>)}</Td>
              </tr>
            );
          })}
        </Table>
        {can(staff, ["admin", "imagerie"]) && (
          <form action={saveDrl} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4">
            <Field label="Examen (début du nom, % = joker)"><Input name="exam_pattern" placeholder="Scanner cérébral%" /></Field>
            <Field label="Indicateur"><select name="metric" className="rounded-lg border border-line px-3 py-2 text-sm"><option value="dlp">PDL (mGy·cm)</option><option value="ctdivol">CTDIvol (mGy)</option><option value="dap">PDS (Gy·cm²)</option></select></Field>
            <Field label="Valeur"><Input name="value" inputMode="decimal" className="w-24" /></Field>
            <Field label="Source"><Input name="source" placeholder="NRD nationaux (ARSN)" /></Field>
            <Submit variant="secondary">Enregistrer</Submit>
          </form>
        )}
      </Card>
      <Card title={`Examens irradiants (90 jours) · ${missing} sans dose structurée`}>
        <Table head={["Date", "Examen", "Patient", "CTDIvol", "PDL", "PDS", ""]} empty="Aucun examen irradiant.">
          {(rows ?? []).map((o) => (
            <tr key={o.id} data-dose-row={over(o) ? "au_dessus" : "ok"}>
              <Td>{o.performed_at ? dateFr(o.performed_at) : "—"}</Td><Td><Link className="text-primary" href={`/imagerie/${o.id}`}>{o.number}</Link> · {o.exam_name}</Td>
              <Td>{fullName(o.patient as unknown as { first_name: string; last_name: string })}</Td>
              <Td>{o.ctdivol ?? "—"}</Td><Td>{o.dlp ?? "—"}</Td><Td>{o.dap ?? "—"}</Td>
              <Td>{over(o) && <Badge tone="danger">&gt; NRD</Badge>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
