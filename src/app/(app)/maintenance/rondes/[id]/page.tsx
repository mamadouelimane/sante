import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, Input, Notice, PageHeader, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { MaintenanceNav } from "../../nav";
import { submitRound } from "../../rondes-actions";

export const metadata = { title: "Ronde technique" };
type I = { id: string; position: number; label: string; kind: string; unit: string | null; min_value: number | null; max_value: number | null };
const bounds = (i: I) => [i.min_value !== null ? `≥ ${i.min_value}` : null, i.max_value !== null ? `≤ ${i.max_value}` : null].filter(Boolean).join(" et ");

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "technique", "direction", "qualite"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: t } = await supabase.from("round_templates").select("id, name, location, round_items(id, position, label, kind, unit, min_value, max_value)").eq("id", id).maybeSingle();
  if (!t) notFound();
  const items = ((t.round_items ?? []) as I[]).sort((a, b) => a.position - b.position);
  const { data: runs } = await supabase.from("round_runs").select("id, done_at, anomalies, notes, by:profiles!round_runs_done_by_fkey(full_name), work_order:work_orders(id, number), round_run_values(item_id, value, ok, anomaly)").eq("template_id", id).order("done_at", { ascending: false }).limit(20);
  type R = { id: string; done_at: string; anomalies: number; notes: string | null; by: { full_name: string } | null; work_order: { id: string; number: string } | null; round_run_values: { item_id: string; value: number | null; ok: boolean | null; anomaly: boolean }[] };
  return (
    <>
      <PageHeader title={`Ronde : ${t.name}`} subtitle={t.location ?? ""} actions={<Link className="text-sm text-primary" href="/maintenance/rondes">← Rondes</Link>} />
      <MaintenanceNav current="/maintenance/rondes" />
      {sp.faite && <Notice tone={Number(sp.faite) ? "warn" : "ok"}><span data-ronde-faite>Ronde enregistrée{Number(sp.faite) ? ` : ${sp.faite} anomalie(s), un ordre de travail a été ouvert.` : ", aucune anomalie."}</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {can(staff, ["admin", "technique"]) && (
        <Card title="Relevés" className="mb-6">
          <form action={submitRound.bind(null, id, items.map((i) => i.id))} data-form-releves>
            <table className="w-full text-sm">
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-b border-line" data-point={i.label}>
                    <td className="py-2 pr-3 font-medium">{i.label}<div className="text-xs text-muted">{i.kind === "mesure" ? `${i.unit ?? ""} · attendu ${bounds(i)}` : "contrôle visuel"}</div></td>
                    <td className="py-2 pr-3">{i.kind === "mesure" ? <Input name={`v_${i.id}`} inputMode="decimal" required className="w-28" aria-label={i.label} /> : (
                      <span className="flex gap-3"><label className="flex items-center gap-1"><input type="radio" name={`ok_${i.id}`} value="oui" required /> Conforme</label><label className="flex items-center gap-1"><input type="radio" name={`ok_${i.id}`} value="non" /> Non conforme</label></span>)}</td>
                    <td className="py-2"><Input name={`c_${i.id}`} placeholder="Commentaire" aria-label={`Commentaire ${i.label}`} /></td>
                  </tr>))}
              </tbody>
            </table>
            <div className="mt-3 flex items-end gap-2"><Input name="notes" placeholder="Observations générales" className="w-96" /><Button>Enregistrer la ronde</Button></div>
          </form>
        </Card>)}
      <h2 className="mb-2 text-base font-semibold">Dernières rondes</h2>
      <Table head={["Date", "Par", ...items.map((i) => i.label), "Suite donnée"]} empty="Aucune ronde réalisée.">
        {((runs ?? []) as unknown as R[]).map((r) => (
          <tr key={r.id} data-passage={r.anomalies}>
            <Td>{dateTimeFr(r.done_at)}</Td><Td className="text-sm">{r.by?.full_name}</Td>
            {items.map((i) => { const v = r.round_run_values.find((x) => x.item_id === i.id); return <Td key={i.id} className={v?.anomaly ? "font-semibold text-danger" : ""}>{v ? (i.kind === "mesure" ? `${Number(v.value).toLocaleString("fr-FR")} ${i.unit ?? ""}` : v.ok ? "✓" : "✗") : ""}</Td>; })}
            <Td>{r.work_order ? <Link className="text-primary underline" href={`/maintenance/ot/${r.work_order.id}`}>{r.work_order.number}</Link> : r.anomalies ? <Badge tone="danger">{r.anomalies}</Badge> : ""}</Td>
          </tr>))}
      </Table>
    </>
  );
}
